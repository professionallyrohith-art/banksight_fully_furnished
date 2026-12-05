import io, json, pickle, secrets, time
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from prep import preprocess, clean, REQUIRED
from db import SessionLocal, Enquiry, User, AuthSession, SavedList, check_password
from urllib.request import urlopen  #@!
MAX_ROWS = 50000
SESSION_HOURS = 12
PROB = "call_probability_%"

MODEL_PATH = Path(__file__).resolve().parent / "final_model.pkl"

with open(MODEL_PATH, "rb") as f:
    model = pickle.load(f)
    
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
#@!

# ---------------- Indian gold and silver rates ----------------


import requests

def fetch_json(url):
    response = requests.get(url, timeout=15)
    response.raise_for_status()
    return response.json()

@app.get("/metals-rate")
def metals_rate():
    try:
        data = fetch_json("https://api.dharun.dev/v1/bullion")

        rates = data["data"]["rates"]

        # Find 24K gold (999 purity)
        gold = next(
            item for item in rates
            if item["metal"] == "gold" and item["purity"] == "999"
        )

        # Find 999-purity silver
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
            "attribution": data["meta"]["source"]["attribution"]
        }
    except Exception as e:
        print("METALS API ERROR:", repr(e))
        raise HTTPException(
            status_code=502,
            detail=str(e)
        )
"""
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Unable to fetch Indian bullion rates."
        )

"""
    
#@!

# ---------------- login ----------------
def current_user(authorization: str = Header(default="")):
    """Used by every employee-only endpoint: checks the 'Authorization: Bearer <token>' header."""
    token = authorization.removeprefix("Bearer ").strip()
    with SessionLocal() as db:
        session = db.get(AuthSession, token) if token else None
        if not session or datetime.utcnow() - session.created_at > timedelta(hours=SESSION_HOURS):
            raise HTTPException(401, "Please sign in.")
        user = db.get(User, session.user_id)
        return {"id": user.id, "username": user.username, "name": user.name}


class LoginIn(BaseModel):
    username: str
    password: str


@app.post("/login")
def login(body: LoginIn):
    with SessionLocal() as db:
        user = db.query(User).filter_by(username=body.username.strip().lower()).first()
        if not user or not check_password(body.password, user.password_hash):
            time.sleep(0.5)                                   # slows down password guessing
            raise HTTPException(401, "Wrong username or password.")
        token = secrets.token_hex(32)
        db.add(AuthSession(token=token, user_id=user.id))
        db.query(AuthSession).filter(AuthSession.created_at < datetime.utcnow() - timedelta(hours=SESSION_HOURS)).delete()
        db.commit()
        return {"token": token, "name": user.name}


@app.post("/logout")
def logout(authorization: str = Header(default="")):
    token = authorization.removeprefix("Bearer ").strip()
    with SessionLocal() as db:
        db.query(AuthSession).filter_by(token=token).delete()
        db.commit()
    return {"ok": True}


class Customer(BaseModel):
    age: int
    job: str
    marital: str
    education: str
    default: str
    loan: str
    duration: int        # seconds (converted to minutes in prep.py)
    campaign: int
    pdays: int
    previous: int
    poutcome: str


@app.post("/predict")
def predict(c: Customer, user=Depends(current_user)):
    row = preprocess(pd.DataFrame([c.model_dump()]))
    return {"probability": float(model.predict_proba(row)[0, 1])}


@app.post("/predict-file")
async def predict_file(file: UploadFile = File(...), user=Depends(current_user)):
    """Score every row of a .csv / .xlsx file and return them, highest probability first."""
    name = (file.filename or "").lower()
    data = await file.read()
    try:
        if name.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(data), sep=None, engine="python")   # detects , or ;
        elif name.endswith(".xlsx"):
            df = pd.read_excel(io.BytesIO(data))
        else:
            raise HTTPException(400, "Please upload a .csv or .xlsx file.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "Could not read the file. Check that it is a valid CSV or Excel file.")

    if len(df) == 0:
        raise HTTPException(400, "The file has no rows.")
    if len(df) > MAX_ROWS:
        raise HTTPException(400, f"The file has more than {MAX_ROWS:,} rows. Please split it.")

    feats = clean(df)
    missing = [c for c in REQUIRED if c not in feats.columns and not (c == "loan" and "housing" in feats.columns)]
    if missing:
        raise HTTPException(400, "Missing column(s): " + ", ".join(missing))

    X = preprocess(feats)
    ok = X.notna().all(axis=1)                       # rows with an unknown job/education/etc. cannot be scored
    prob = pd.Series(np.nan, index=X.index)
    if ok.any():
        prob[ok] = model.predict_proba(X[ok])[:, 1]

    out = df.copy()
    out[PROB] = (prob * 100).round(1)
    out = out.sort_values(PROB, ascending=False, na_position="last", kind="stable").reset_index(drop=True)
    out.insert(0, "rank", [i + 1 if not np.isnan(p) else None for i, p in enumerate(out[PROB])])
    result = {
        "total": int(len(out)),
        "scored": int(ok.sum()),
        "skipped": int((~ok).sum()),
        "columns": list(out.columns),
        "rows": json.loads(out.to_json(orient="records")),
    }

    # save the ranked list under this employee's login
    with SessionLocal() as db:
        row = SavedList(user_id=user["id"], name=file.filename or "upload", total=result["total"],
                        scored=result["scored"], skipped=result["skipped"],
                        data=json.dumps({"columns": result["columns"], "rows": result["rows"]}))
        db.add(row)
        db.commit()
        result["saved"] = {"id": row.id, "name": row.name}
    return result


# ---------------- each employee's saved lists ----------------
def own_list(db, list_id, user):
    row = db.get(SavedList, list_id)
    if not row or row.user_id != user["id"]:                  # employees only ever see their own lists
        raise HTTPException(404, "List not found.")
    return row


@app.get("/saved-lists")
def saved_lists(user=Depends(current_user)):
    with SessionLocal() as db:
        rows = (db.query(SavedList.id, SavedList.name, SavedList.total, SavedList.scored, SavedList.skipped, SavedList.created_at)
                  .filter(SavedList.user_id == user["id"]).order_by(SavedList.id.desc()).all())
        return [{"id": r.id, "name": r.name, "total": r.total, "scored": r.scored, "skipped": r.skipped,
                 "time": r.created_at.strftime("%d %b %Y, %H:%M")} for r in rows]


@app.get("/saved-lists/{list_id}")
def saved_list(list_id: int, user=Depends(current_user)):
    with SessionLocal() as db:
        row = own_list(db, list_id, user)
        return {"id": row.id, "name": row.name, "total": row.total, "scored": row.scored,
                "skipped": row.skipped, **json.loads(row.data)}


@app.delete("/saved-lists/{list_id}")
def delete_saved_list(list_id: int, user=Depends(current_user)):
    with SessionLocal() as db:
        db.delete(own_list(db, list_id, user))
        db.commit()
    return {"ok": True}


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
def list_enquiries(user=Depends(current_user)):
    with SessionLocal() as db:
        rows = db.query(Enquiry).order_by(Enquiry.id.desc()).all()
        return [{"id": r.id, "name": r.name, "phone": r.phone, "message": r.message,
                 "amount": r.amount, "years": r.years, "months": r.months,
                 "time": r.created_at.strftime("%d %b %Y, %H:%M")} for r in rows]


# Serve the website too, so one command runs everything: open http://localhost:8000
# (this must stay last, after all the API routes)
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parent.parent / "frontend", html=True), name="site")
