import hashlib
import secrets
import time
from threading import BoundedSemaphore

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .models import Login, Story, Writer

TTL = 7 * 86400
# Limit concurrent memory-hard password checks on the shared VPS.
slots = BoundedSemaphore(2)


def password_hash(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    with slots:
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt),
                                n=2**17, r=8, p=1, maxmem=160*1024**2)
    return salt + "." + digest.hex()


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def login(db: Session, user: Writer) -> str:
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    db.execute(delete(Login).where(Login.expires <= now))
    db.execute(delete(Login).where(Login.writer_id == user.id))
    db.add(Login(writer_id=user.id, expires=now + TTL, digest=digest(token)))
    db.commit()
    return token


def identify(db: Session, token: str) -> Writer | None:
    return db.scalar(select(Writer).join(Login).where(
        Login.digest == digest(token), Login.expires > int(time.time())
    ))


def serialize(story: Story, body: bool = True) -> dict:
    result = dict(id=story.id, title=story.title, author=story.writer.username,
                  status=story.status, updated=story.updated)
    if body:
        result["body"] = story.body
    return result


def next_status(user: Writer, story: Story | None, action: str) -> str | None:
    if story and story.writer_id != user.id:
        return None
    if action == "publish":
        return "published" if user.role in ("author", "editor") else None
    if story and story.status == "published" and user.role == "contributor":
        return None
    return {"save": "draft", "submit": "pending"}.get(action)
