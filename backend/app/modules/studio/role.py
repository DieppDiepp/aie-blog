"""Assign roles from the operator console only."""
import argparse
from sqlalchemy import select
from app.core.database import SessionLocal
from .models import Writer

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("username")
    parser.add_argument("role", choices=["author", "editor", "contributor"])
    args = parser.parse_args()
    with SessionLocal() as db:
        writer = db.scalar(select(Writer).where(Writer.username == args.username))
        if not writer:
            raise SystemExit("Không tìm thấy tài khoản")
        writer.role = args.role
        db.commit()
