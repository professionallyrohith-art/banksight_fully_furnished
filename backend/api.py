import io
import json
import pickle
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.prep import preprocess, clean, REQUIRED
from backend.db import SessionLocal, Enquiry, User, SavedList

MAX_ROWS = 50000
PROB = "call_probability_%"
DEMO_USERNAME = "employee1"  # All demo uploads are stored under this shared account.

MODEL_PATH = Path(__file__).resolve().parent / "final_model.pkl"
with open(MODEL_PATH, "rb") as f:
    model = pickle.load(f)

app = FastAPI(title="BankSight Demo API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_demo_user_id(db):
    """Return the shared demo account ID used to associate every saved upload."""
    demo_user = db.query(User).filter_by(username=DEMO_USERNAME).first()
    if demo_user is None:
        raise HTTPException(
            status_code=500,
            detail=(
                "The shared demo account 'employee1' was not found. "
                "Check that db.py has initialized the users table and seeded users."
            ),
        )
    return demo_user.id


# ---------------- Indian gold and silver rates ----------------
def fetch_json(url):
    response = requests.get(url, timeout=15)
    response.raise_for_status()
    return response.json()


@app.get("/metals-rate")
def metals_rate():
    try:
        data = fetch_json("https://api.dharun.dev/v1/bullion")
        rates = data["data"]["rates"]
        gold = next(
            item for item in rates
            if item["metal"] == "gold" and item["purity"] == "999"
        )
        silver = next(
            item for item in rates
            if item["metal"] == "silver" and item["purity"] == "999"
        )
        return {
            "currency": "INR",
            "gold_karat": gold["karat"],
            "gold_per_gram": gold["perGram"],
            "gold_per_10_grams": gold["rupees"],
            "silver_per_gram": silver["perGram"],
            "silver_per_kg": silver["rupees"],
            "date": data["data"]["date"],
            "session": gold["session"],
            "source": "IBJA",
            "attribution": data["meta"]["source"]["attribution"],
        }
    except Exception as e:
        print("METALS API ERROR:", repr(e))
        raise HTTPException(status_code=502, detail=str(e))


# ---------------- Single-customer prediction ----------------
class Customer(BaseModel):
    age: int
    job: str
    marital: str
    education: str
    default: str
    loan: str
    duration: int  # seconds (converted to minutes in prep.py)
    campaign: int
    pdays: int
    previous: int
    poutcome: str


@app.post("/predict")
def predict(c: Customer):
    row = preprocess(pd.DataFrame([c.model_dump()]))
    return {"probability": float(model.predict_proba(row)[0, 1])}


# ---------------- Bulk prediction and shared saving ----------------
@app.post("/predict-file")
async def predict_file(file: UploadFile = File(...)):
    """Score a CSV/XLSX file, rank rows, and save it to the shared demo dashboard."""
    name = (file.filename or "").lower()
    data = await file.read()

    try:
        if name.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(data), sep=None, engine="python")
        elif name.endswith(".xlsx"):
            df = pd.read_excel(io.BytesIO(data))
        else:
            raise HTTPException(400, "Please upload a .csv or .xlsx file.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            400,
            "Could not read the file. Check that it is a valid CSV or Excel file.",
        )

    if len(df) == 0:
        raise HTTPException(400, "The file has no rows.")
    if len(df) > MAX_ROWS:
        raise HTTPException(
            400,
            f"The file has more than {MAX_ROWS:,} rows. Please split it.",
        )

    feats = clean(df)
    missing = [
        c for c in REQUIRED
        if c not in feats.columns and not (c == "loan" and "housing" in feats.columns)
    ]
    if missing:
        raise HTTPException(400, "Missing column(s): " + ", ".join(missing))

    X = preprocess(feats)
    ok = X.notna().all(axis=1)
    prob = pd.Series(np.nan, index=X.index)
    if ok.any():
        prob[ok] = model.predict_proba(X[ok])[:, 1]

    out = df.copy()
    out[PROB] = (prob * 100).round(1)
    out = out.sort_values(
        PROB, ascending=False, na_position="last", kind="stable"
    ).reset_index(drop=True)
    out.insert(
        0,
        "rank",
        [i + 1 if not np.isnan(p) else None for i, p in enumerate(out[PROB])],
    )

    result = {
        "total": int(len(out)),
        "scored": int(ok.sum()),
        "skipped": int((~ok).sum()),
        "columns": list(out.columns),
        "rows": json.loads(out.to_json(orient="records")),
    }

    # All visitors save into the same demo account, so everyone sees the same lists.
    with SessionLocal() as db:
        demo_user_id = get_demo_user_id(db)
        row = SavedList(
            user_id=demo_user_id,
            name=file.filename or "upload",
            total=result["total"],
            scored=result["scored"],
            skipped=result["skipped"],
            data=json.dumps({"columns": result["columns"], "rows": result["rows"]}),
        )
        db.add(row)
        db.commit()
        result["saved"] = {"id": row.id, "name": row.name}

    return result


# ---------------- Shared saved lists ----------------
@app.get("/saved-lists")
def saved_lists():
    """Return all saved lists in the shared demo dashboard."""
    with SessionLocal() as db:
        rows = (
            db.query(
                SavedList.id,
                SavedList.name,
                SavedList.total,
                SavedList.scored,
                SavedList.skipped,
                SavedList.created_at,
            )
            .order_by(SavedList.id.desc())
            .all()
        )
        return [
            {
                "id": r.id,
                "name": r.name,
                "total": r.total,
                "scored": r.scored,
                "skipped": r.skipped,
                "time": r.created_at.strftime("%d %b %Y, %H:%M"),
            }
            for r in rows
        ]


@app.get("/saved-lists/{list_id}")
def saved_list(list_id: int):
    """Open any saved list in the shared demo dashboard."""
    with SessionLocal() as db:
        row = db.get(SavedList, list_id)
        if row is None:
            raise HTTPException(404, "List not found.")
        return {
            "id": row.id,
            "name": row.name,
            "total": row.total,
            "scored": row.scored,
            "skipped": row.skipped,
            **json.loads(row.data),
        }


@app.delete("/saved-lists/{list_id}")
def delete_saved_list(list_id: int):
    """Delete a saved list from the shared demo dashboard."""
    with SessionLocal() as db:
        row = db.get(SavedList, list_id)
        if row is None:
            raise HTTPException(404, "List not found.")
        db.delete(row)
        db.commit()
    return {"ok": True}


# ---------------- Customer enquiries ----------------
class EnquiryIn(BaseModel):
    name: str
    phone: str
    message: str = ""
    amount: int
    years: int
    months: int


@app.post("/enquiries")
def add_enquiry(e: EnquiryIn):
    with SessionLocal() as db:
        db.add(Enquiry(**e.model_dump()))
        db.commit()
    return {"ok": True}


@app.get("/enquiries")
def list_enquiries():
    """Return all customer enquiries to the shared demo dashboard."""
    with SessionLocal() as db:
        rows = db.query(Enquiry).order_by(Enquiry.id.desc()).all()
        return [
            {
                "id": r.id,
                "name": r.name,
                "phone": r.phone,
                "message": r.message,
                "amount": r.amount,
                "years": r.years,
                "months": r.months,
                "time": r.created_at.strftime("%d %b %Y, %H:%M"),
            }
            for r in rows
        ]


# Serve the website too. Keep this mount after all API routes.
app.mount(
    "/",
    StaticFiles(directory=Path(__file__).resolve().parent.parent / "frontend", html=True),
    name="site",
)
