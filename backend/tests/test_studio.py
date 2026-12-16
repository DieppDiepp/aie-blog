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


def test_editorial_workflow():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Session = sessionmaker(engine)
    Base.metadata.create_all(engine)
    app = FastAPI()
    app.include_router(router, prefix="/api")

    def test_db():
        with Session() as db:
            yield db
    app.dependency_overrides[get_db] = test_db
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
    assert b.get(base+"public").json()[0]["minutes"] == 3
    assert b.post(base+"stories", json=dict(edit, updated=edited["updated"], action="save")).status_code == 200
    assert b.get(detail).status_code == 404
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
