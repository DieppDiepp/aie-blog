import secrets
import time
from typing import Literal

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.core.config import settings
from app.core.database import get_db
from . import service
from .models import Login, Story, Writer


def same_site(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    if request.method != "GET" and request.headers.get("x-aie-studio") != "1":
        raise HTTPException(403, "Yêu cầu không hợp lệ")


router = APIRouter(prefix="/studio", dependencies=[Depends(same_site)])


class Account(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9_]{3,32}$")
    password: str = Field(min_length=12, max_length=128)


class AuthoredAction(BaseModel):
    # Cookies are shared across tabs. Never attribute a draft or decision to
    # a different signed-in account after a switch in another tab.
    account: str | None = Field(default=None, max_length=32)

    def check_account(self, user: Writer):
        if self.account is not None and self.account != user.username:
            raise HTTPException(403, "Tài khoản đã thay đổi. Hãy tải bản thảo trước khi mở lại trang.")


class Edit(AuthoredAction):
    id: int | None = None
    updated: int | None = None
    title: str = Field(min_length=1, max_length=180)
    body: str = Field(min_length=1, max_length=50000)
    action: Literal["save", "submit", "publish"]


def who(db: Session = Depends(get_db), aie_session: str = Cookie("")) -> Writer:
    user = service.identify(db, aie_session)
    if not user:
        raise HTTPException(401, "Vui lòng đăng nhập lại")
    return user


@router.post("/account/{mode}")
def account(mode: Literal["register", "login"], data: Account, response: Response,
            db: Session = Depends(get_db)):
    if mode == "register":
        user = Writer(username=data.username, password_hash=service.password_hash(data.password))
        db.add(user)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Tên tài khoản đã được sử dụng")
    else:
        user = db.scalar(select(Writer).where(Writer.username == data.username))
        salt = user.password_hash.split(".")[0] if user else None
        result = service.password_hash(data.password, salt)
        if not user or not secrets.compare_digest(result, user.password_hash):
            raise HTTPException(401, "Tên đăng nhập hoặc mật khẩu chưa đúng")
    response.set_cookie("aie_session", service.login(db, user), max_age=service.TTL,
                        secure=settings.frontend_origin.startswith("https://"),
                        httponly=True, samesite="lax", path="/api/studio")
    return {"username": user.username}


@router.post("/logout")
def logout(response: Response, aie_session: str = Cookie(""), db: Session = Depends(get_db)):
    db.execute(delete(Login).where(Login.digest == service.digest(aie_session)))
    db.commit()
    response.delete_cookie("aie_session", path="/api/studio")
    return {"ok": True}


@router.get("/me")
def me(user: Writer = Depends(who), db: Session = Depends(get_db)):
    # Do not hydrate Story or its joined Writer for the shelf: an editor
    # might have 130 manuscripts, each up to 50,000 characters.
    index = select(
        Story.id, Story.title, Story.updated, Story.status, Writer.username.label("author")
    ).join(Writer, Story.writer_id == Writer.id)
    own = index.where(Story.writer_id == user.id).order_by(Story.updated.desc(), Story.id.desc())
    queue = index.where(Story.status == "pending").order_by(Story.updated, Story.id)
    return dict(username=user.username, role=user.role,
                stories=db.execute(own.limit(100)).mappings().all(),
                queue=db.execute(queue.limit(30)).mappings().all()
                if user.role == "editor" else [])


@router.get("/me/stories/{story_id}")
def read_manuscript(story_id: int, x_aie_account: str = Header(max_length=32),
                    user: Writer = Depends(who), db: Session = Depends(get_db)):
    # Check the cookie on every open, independently of the earlier index.
    if x_aie_account != user.username:
        raise HTTPException(403, "Tài khoản đã thay đổi. Hãy mở lại bàn viết.")
    allowed = Story.writer_id == user.id
    if user.role == "editor":
        allowed = allowed | (Story.status == "pending")
    story = db.scalar(select(Story).where(Story.id == story_id, allowed))
    if not story:
        raise HTTPException(404, "Bài này không còn trong danh sách. Hãy làm mới.")
    return service.serialize(story)


def _commit_story(db: Session, story: Story) -> dict:
    # Multiple writes can occur in one millisecond, including a review after a submit.
    story.updated = max(time.time_ns() // 1_000_000, (story.updated or 0) + 1)
    try:
        db.flush()
        # Freeze the exact revision we wrote before commit expires ORM instances.
        result = service.serialize(story)
        db.commit()
        return result
    except StaleDataError as exc:
        db.rollback()
        raise HTTPException(409, "Bài viết vừa thay đổi. Hãy tải lại bản mới nhất.") from exc


@router.post("/stories")
def update(data: Edit, user: Writer = Depends(who), db: Session = Depends(get_db)):
    data.check_account(user)
    if not data.title.strip() or not data.body.strip():
        raise HTTPException(422, "Cần tiêu đề và nội dung")
    story = db.get(Story, data.id) if data.id is not None else None
    if data.id is not None and not story:
        raise HTTPException(404, "Không tìm thấy bài")
    status = service.next_status(user, story, data.action)
    if not status:
        raise HTTPException(403, "Bạn chưa có quyền thực hiện thao tác này")
    if story and data.updated != story.updated:
        raise HTTPException(409, "Bản thảo đã thay đổi. Hãy tải lại trước khi lưu.")
    if not story:
        story = Story(writer_id=user.id)
        db.add(story)
    story.title, story.body = data.title.strip(), data.body.strip()
    story.status = status
    return _commit_story(db, story)


class Decision(AuthoredAction):
    id: int
    updated: int
    approve: bool


@router.post("/review")
def review(data: Decision, user: Writer = Depends(who), db: Session = Depends(get_db)):
    data.check_account(user)
    if user.role != "editor":
        raise HTTPException(403, "Cần quyền biên tập")
    story = db.get(Story, data.id)
    if not story or story.status != "pending" or data.updated != story.updated:
        raise HTTPException(409, "Bản thảo đã thay đổi. Hãy tải lại trước khi duyệt.")
    story.status = "published" if data.approve else "draft"
    return _commit_story(db, story)


def reading_minutes(characters: int) -> int:
    # Use the same estimate on the shelf and in the reader without fetching
    # up to five million characters of article bodies for every index.
    return max(1, (characters + 500) // 1000)


PAGE_SIZE = 20


def _public_index():
    return (
        select(Story.id, Story.title, Story.updated, Writer.username, func.length(Story.body))
        .join(Writer, Story.writer_id == Writer.id)
        .where(Story.status == "published")
        .order_by(Story.updated.desc(), Story.id.desc())
    )


def _public_items(db: Session, query):
    return [
        dict(id=story_id, title=title, author=author, updated=updated,
             status="published", minutes=reading_minutes(length))
        for story_id, title, updated, author, length in db.execute(query)
    ]


@router.get("/public")
def feed(db: Session = Depends(get_db)):
    return _public_items(db, _public_index().limit(100))


@router.get("/writers")
def writers(page: int = Query(1, ge=1), q: str = Query("", pattern=r"^[A-Za-z0-9_]{0,32}$"),
            db: Session = Depends(get_db)):
    latest = func.max(Story.updated).label("updated")
    index = (
        select(Writer.username.label("author"), func.count().label("count"), latest)
        .join(Story, Story.writer_id == Writer.id)
        .where(Story.status == "published")
        .group_by(Writer.username)
    )
    if q:
        index = index.where(Writer.username.contains(q.lower(), autoescape=True))
    total = db.scalar(select(func.count()).select_from(index.subquery()))
    offset = (page - 1) * PAGE_SIZE
    query = index.order_by(latest.desc(), Writer.username).limit(PAGE_SIZE).offset(offset)
    items = db.execute(query).mappings().all() if offset < total else []
    return dict(items=items, page=page, total=total)


@router.get("/writers/{username}")
def writer_stories(username: str, page: int = Query(1, ge=1), db: Session = Depends(get_db)):
    author = username.lower()
    index = _public_index().where(Writer.username == author)
    total = db.scalar(index.with_only_columns(func.count(Story.id)).order_by(None))
    if not total:
        raise HTTPException(404, "Không tìm thấy tác giả")
    offset = (page - 1) * PAGE_SIZE
    items = _public_items(db, index.limit(PAGE_SIZE).offset(offset)) if offset < total else []
    return dict(author=author, items=items, page=page, total=total)


@router.get("/public/{story_id}")
def public_story(story_id: int, db: Session = Depends(get_db)):
    story = db.get(Story, story_id)
    if not story or story.status != "published":
        raise HTTPException(404, "Không tìm thấy bài")
    return dict(service.serialize(story), minutes=reading_minutes(len(story.body)))
