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
    assert a.get(base+"me").json()["stories"] == [pending]
    vote = dict(id=item["id"], updated=pending["updated"], approve=True)
    assert b.post(base+"review", json=vote).status_code == 403
    with Session() as db:
        db.scalar(select(Writer).where(Writer.username == "reviewer")).role = "editor"
        db.commit()
    assert len(b.get(base+"me").json()["queue"]) == 1
    assert b.post(base+"review", json=dict(vote, updated=0)).status_code == 409
    assert b.post(base+"review", json=dict(vote, account="writer")).status_code == 403
    assert b.post(base+"review", json=dict(vote, account="reviewer")).status_code == 200
    assert a.get(url).json()["author"] == "writer"
    assert a.post(base+"stories", json=data).status_code == 403
    assert b.post(base+"stories", json=dict(title="Direct", body="Text", action="publish")).status_code == 200
    assert len(a.get(base+"public").json()) == 2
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
