import pandas as pd

# Columns in the exact order (and with the exact names) the model was trained on.
# Note: "loan " has a trailing space, as in the training data.
FEATURES = ["age", "job", "marital", "education", "default", "duration","campaign", "pdays", "previous", "poutcome", "loan "]

# Columns an uploaded file must have ("loan" may be replaced by "housing")
REQUIRED = ["age", "job", "marital", "education", "default", "loan","duration", "campaign", "pdays", "previous", "poutcome"]

JOB = {"admin.": 0, "blue-collar": 1, "entrepreneur": 2, "housemaid": 3, "management": 4, "retired": 5,
       "self-employed": 6, "services": 7, "student": 8, "technician": 9, "unemployed": 10, "unknown": 11}

EDUCATION = {"illiterate": 0, "basic": 1, "basic.4y": 1, "basic.6y": 1, "basic.9y": 1,
             "high.school": 2, "university.degree": 3, "professional.course": 4}

POUTCOME = {"nonexistent": -1, "failure": 0, "success": 1}

YES_NO = {"yes": 1, "no": 0}


def clean(df):
    """Lower-case and trim column names and text values (used for uploaded files)."""
    d = df.copy()
    d.columns = [str(c).strip().lower() for c in d.columns]
    for c in d.columns:
        if not pd.api.types.is_numeric_dtype(d[c]):
            d[c] = d[c].astype(str).str.strip().str.lower()
    return d


def preprocess(df):
    df = df.copy()
    for c in ["age", "duration", "campaign", "pdays", "previous"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["marital"] = (df["marital"] == "married").astype(int)         # married = 1, single/divorced = 0
    df["default"] = df["default"].map(YES_NO).fillna(0).astype(int)  # yes/no = 1/0, "unknown" = 0
    loan = df["loan"].map(YES_NO).fillna(0).astype(int) if "loan" in df else 0
    if "housing" in df:                                               # loan = loan OR housing
        loan = loan | df["housing"].map(YES_NO).fillna(0).astype(int)
    df["loan "] = loan
    df["pdays"] = df["pdays"].replace(999, -1)                        # 999 -> -1 (never contacted)
    df["education"] = df["education"].map(EDUCATION)                 # unknown values become NaN
    df["job"] = df["job"].map(JOB)
    df["poutcome"] = df["poutcome"].map(POUTCOME)
    df["duration"] = df["duration"] / 60                              # the model expects minutes
    return df[FEATURES]
