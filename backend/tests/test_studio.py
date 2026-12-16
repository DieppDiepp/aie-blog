import secrets

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.core.database import Base, get_db
from app.modules.studio.models import Story, Writer
from app.modules.studio.router import _commit_story, router


@pytest.fixture
def studio():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Session = sessionmaker(engine)
    Base.metadata.create_all(engine)
    app = FastAPI()
    app.include_router(router, prefix="/api")

    def test_db():
        with Session() as db:
            yield db
    app.dependency_overrides[get_db] = test_db
    yield app, Session
    engine.dispose()


def test_editorial_workflow(studio):
    app, Session = studio
    base = "/api/studio/"
    password = secrets.token_urlsafe()
    headers = {"x-aie-studio": "1"}
    a, b = [TestClient(app, base_url="https://testserver", headers=headers) for _ in range(2)]
    assert a.get(base+"me").status_code == 401
    for client, name in [(a, "writer"), (b, "reviewer")]:
        assert client.post(base+"account/register", json=dict(username=name, password=password)).status_code == 200
    data = dict(title="Demo", body="**Hello**", action="save")
    assert b.post(base+"stories", json=dict(data, account="writer")).status_code == 403
    assert not b.get(base+"me").json()["stories"]
    item = a.post(base+"stories", json=dict(data, account="writer")).json()
    data["id"] = item["id"]
    url = base+"public/"+str(item["id"])
    assert b.get(url).status_code == 404
    assert b.post(base+"stories", json=data).status_code == 403
    assert a.post(base+"stories", json=data).status_code == 409
    data["updated"] = item["updated"]
    assert a.post(base+"stories", json=dict(data, action="publish")).status_code == 403
    pending = a.post(base+"stories", json=dict(data, action="submit")).json()
    assert a.post(base+"stories", json=dict(data, body="Old tab")).status_code == 409
    metadata = {k: v for k, v in pending.items() if k != "body"}
    index = a.get(base+"me")
    assert index.json()["stories"] == [metadata]
    assert "no-store" in index.headers["cache-control"]
    private = base+"me/stories/"+str(item["id"])
    owner = {"x-aie-account": "writer"}
    editor = {"x-aie-account": "reviewer"}
    assert TestClient(app).get(private, headers=owner).status_code == 401
    assert a.get(private, headers=editor).status_code == 403
    assert b.get(private, headers=editor).status_code == 404
    response = a.get(private, headers=owner)
    assert response.json() == pending
    assert "no-store" in response.headers["cache-control"]
    vote = dict(id=item["id"], updated=pending["updated"], approve=True)
    assert b.post(base+"review", json=vote).status_code == 403
    with Session() as db:
        db.scalar(select(Writer).where(Writer.username == "reviewer")).role = "editor"
        db.commit()
    assert b.get(base+"me").json()["queue"] == [metadata]
    assert b.get(private, headers=editor).json() == pending
    # An editor can open pending submissions, never another writer's drafts.
    hidden = a.post(base+"stories", json=dict(title="Private", body="Secret", action="save")).json()
    assert b.get(base+"me/stories/"+str(hidden["id"]), headers=editor).status_code == 404
    assert b.post(base+"review", json=dict(vote, updated=0)).status_code == 409
    assert b.post(base+"review", json=dict(vote, account="writer")).status_code == 403
    assert b.post(base+"review", json=dict(vote, account="reviewer")).status_code == 200
    assert b.get(private, headers=editor).status_code == 404
    assert a.get(private, headers=owner).json()["status"] == "published"
    assert a.get(url).json()["author"] == "writer"
    assert a.post(base+"stories", json=data).status_code == 403
    assert b.post(base+"stories", json=dict(title="Direct", body="Text", action="publish")).status_code == 200
    public = a.get(base+"public").json()
    assert len(public) == 2
    assert public[0]["title"] == "Direct"
    assert all(set(row) == {"id", "title", "author", "status", "updated", "minutes"} for row in public)
    assert all(row["status"] == "published" and row["minutes"] == 1 for row in public)
    # An author's changes must propagate to both the index and direct URL.
    item = public[0]
    detail = base+"public/"+str(item["id"])
    edit = dict(id=item["id"], updated=item["updated"], title="Chi tiết",
                body="Kiến thức " * 300, action="publish")
    edited = b.post(base+"stories", json=edit).json()
    assert b.get(detail).json()["minutes"] == 3
    portfolio = base+"writers/reviewer"
    assert a.get(portfolio).json()["items"] == [a.get(base+"public").json()[0]]
    assert a.get(base+"writers").json()["total"] == 2
    assert b.get(base+"public").json()[0]["minutes"] == 3
    assert b.post(base+"stories", json=dict(edit, updated=edited["updated"], action="save")).status_code == 200
    assert b.get(detail).status_code == 404
    assert a.get(portfolio).status_code == 404
    assert [row["author"] for row in a.get(base+"writers").json()["items"]] == ["writer"]
    assert [s["id"] for s in b.get(base+"public").json()] == [data["id"]]
    a.post(base+"logout")
    assert a.get(base+"me").status_code == 401
    assert a.post(base+"account/login", json=dict(username="writer", password=password)).status_code == 200


def test_conflicting_edits_and_review_in_one_millisecond(monkeypatch):
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    Session = sessionmaker(engine)
    monkeypatch.setattr("app.modules.studio.router.time.time_ns", lambda: 1_000_000_000)
    with Session() as db:
        story = Story(writer=Writer(username="alice", password_hash="unused"),
                      title="Test", body="v1", status="pending")
        db.add(story)
        first = _commit_story(db, story)
        assert first["updated"] == 1000

    with Session() as writer, Session() as editor:
        stale = editor.get(Story, first["id"])
        current = writer.get(Story, first["id"])
        current.body = "v2"
        assert _commit_story(writer, current)["updated"] == 1001
        stale.status = "published"
        with pytest.raises(HTTPException) as conflict:
            _commit_story(editor, stale)
        assert conflict.value.status_code == 409
        latest = editor.get(Story, first["id"])
        assert (latest.body, latest.status) == ("v2", "pending")
        latest.status = "published"
        assert _commit_story(editor, latest)["updated"] == 1002


def test_public_writer_privacy_and_search(studio):
    app, Session = studio
    with Session() as db:
        for name in ("a_b", "axb", "hidden"):
            writer = Writer(username=name, password_hash="unused")
            for status in ("pending", "draft"):
                db.add(Story(writer=writer, title=status, body="secret", status=status, updated=99))
            if name != "hidden":
                db.add(Story(writer=writer, title="Read", body="x" * 2200, status="published", updated=10))
        db.commit()

    client = TestClient(app)
    url = "/api/studio/writers"
    row = dict(author="a_b", count=1, updated=10)
    assert client.get(url).json() == dict(items=[row, dict(row, author="axb")], page=1, total=2)
    for q in ("_", "A_", "_B"):
        assert client.get(url, params={"q": q}).json() == dict(items=[row], page=1, total=1)
    assert client.get(url, params={"q": "X"}).json()["items"] == [dict(row, author="axb")]
    assert client.get(url, params={"q": "%"}).status_code == 422
    assert client.get(url, params={"q": "hidden"}).json() == dict(items=[], page=1, total=0)
    missing = client.get(url + "/missing")
    hidden = client.get(url + "/hidden")
    assert missing.status_code == hidden.status_code == 404
    assert missing.json() == hidden.json()
    story = next(s for s in client.get("/api/studio/public").json() if s["author"] == "a_b")
    assert story["minutes"] == 2 and "body" not in story
    assert client.get(url + "/a_b").json() == dict(author="a_b", items=[story], page=1, total=1)
    for path in (url, url + "/a_b"):
        assert client.get(path, params={"page": 0}).status_code == 422


def test_writer_pages_beyond_public_feed(studio):
    app, Session = studio
    with Session() as db:
        # Equal timestamps cross page boundaries in both lists.
        for i in reversed(range(20)):
            db.add(Story(writer=Writer(username=f"old{i:02}", password_hash="unused"),
                         title="Old", body="Text", status="published", updated=1))
        writer = Writer(username="recent", password_hash="unused")
        for i in range(101):
            db.add(Story(writer=writer, title=str(i), body="Text", status="published", updated=2))
        db.add(Story(writer=writer, title="Latest", body="Text", status="published", updated=3))
        db.commit()

    client = TestClient(app)
    url = "/api/studio/writers"
    assert len(client.get("/api/studio/public").json()) == 100
    rows = [dict(author="recent", count=102, updated=3)] + [
        dict(author=f"old{i:02}", count=1, updated=1) for i in range(20)
    ]
    for page in range(1, 4):
        result = client.get(url, params={"page": page}).json()
        assert result == dict(items=rows[(page-1)*20:page*20], total=21, page=page)
    assert client.get(url + "/old19").json()["items"][0]["title"] == "Old"
    titles = ["Latest"] + [str(i) for i in reversed(range(101))]
    for page in range(1, 8):
        result = client.get(url + "/recent", params={"page": page}).json()
        assert result["total"] == 102 and result["page"] == page
        assert [s["title"] for s in result["items"]] == titles[(page-1)*20:page*20]
