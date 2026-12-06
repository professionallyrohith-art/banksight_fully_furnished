import hashlib, hmac, os, secrets
from datetime import datetime
from sqlalchemy import create_engine, Column, ForeignKey, Integer, String, Text, DateTime, text
from sqlalchemy.dialects.mysql import LONGTEXT
from sqlalchemy.orm import declarative_base, sessionmaker

# Set DATABASE_URL in your terminal, e.g.
#   mysql+pymysql://root:YOUR_PASSWORD@localhost:3306/district_bank
"""
DATABASE_URL = os.getenv("DATABASE_URL", "mysql+pymysql://root:admin@localhost:3306/banksight")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
"""

# Database connection URL
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "mysql://3gDnDH4gXdzNL6X.root:lFpa7c4ExfjuOctb@gateway01.ap-northeast-1.prod.aws.tidbcloud.com:4000/banksight"
)

# TiDB CA certificate path (optional for local MySQL)
CA_CERT_PATH = os.getenv("TIDB_CA_PATH")

# SSL configuration
connect_args = {}

if CA_CERT_PATH:
    if not os.path.isfile(CA_CERT_PATH):
        raise FileNotFoundError(
            f"TiDB CA certificate not found: {CA_CERT_PATH}"
        )

    connect_args = {
        "ssl_ca": CA_CERT_PATH,
        "ssl_verify_cert": True,
        "ssl_verify_identity": True
    }

# Create SQLAlchemy engine
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args=connect_args
)


SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


class Enquiry(Base):
    __tablename__ = "enquiries"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    phone = Column(String(30), nullable=False)
    message = Column(Text)
    amount = Column(Integer)          # amount the customer planned to invest (₹)
    years = Column(Integer)
    months = Column(Integer)
    created_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"))


class User(Base):                     # bank employees who can log in
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False)
    name = Column(String(100), nullable=False)
    password_hash = Column(String(200), nullable=False)


class AuthSession(Base):              # one row per logged-in browser
    __tablename__ = "sessions"
    token = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class SavedList(Base):                # a ranked call list saved from an uploaded file
    __tablename__ = "saved_lists"
    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    name = Column(String(255), nullable=False)          # the uploaded file's name
    total = Column(Integer)
    scored = Column(Integer)
    skipped = Column(Integer)
    data = Column(Text().with_variant(LONGTEXT(), "mysql"), nullable=False)   # columns and ranked rows as JSON
    created_at = Column(DateTime, server_default=text("CURRENT_TIMESTAMP"))


# ---- passwords: salted PBKDF2, never stored in plain text ----
def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 200_000).hex()
    return f"{salt}${digest}"


def check_password(password, stored):
    salt = stored.split("$")[0]
    return hmac.compare_digest(hash_password(password, salt), stored)


# The two employee accounts created the first time the server starts
# (change a password later with:  python set_password.py employee1 NewPassword)
SEED_USERS = [
    ("employee1", "Bank Employee 1", os.getenv("EMPLOYEE1_PASSWORD", "Bank@Emp1")),
    ("employee2", "Bank Employee 2", os.getenv("EMPLOYEE2_PASSWORD", "Bank@Emp2")),
]


def seed_users():
    with SessionLocal() as db:
        for username, name, password in SEED_USERS:
            if not db.query(User).filter_by(username=username).first():
                db.add(User(username=username, name=name, password_hash=hash_password(password)))
        db.commit()


Base.metadata.create_all(engine)      # creates the tables on startup if they don't exist
seed_users()
