"""Change an employee's password:   python set_password.py employee1 NewPassword"""
import sys
from db import SessionLocal, User, hash_password

if len(sys.argv) != 3:
    sys.exit("Usage: python set_password.py <username> <new password>")

username, password = sys.argv[1].lower(), sys.argv[2]
with SessionLocal() as db:
    user = db.query(User).filter_by(username=username).first()
    if not user:
        sys.exit(f"No user named {username}")
    user.password_hash = hash_password(password)
    db.commit()
print(f"Password updated for {username}")
