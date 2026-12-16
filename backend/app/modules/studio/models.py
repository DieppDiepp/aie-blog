from sqlalchemy import BigInteger, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Writer(Base):
    __tablename__ = "writers"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(32), unique=True)
    password_hash: Mapped[str] = mapped_column(String(160))
    role: Mapped[str] = mapped_column(String(16), default="contributor")


class Login(Base):
    __tablename__ = "writer_sessions"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    writer_id: Mapped[int] = mapped_column(ForeignKey("writers.id"), index=True)
    expires: Mapped[int] = mapped_column(index=True)


class Story(Base):
    __tablename__ = "stories"

    id: Mapped[int] = mapped_column(primary_key=True)
    writer_id: Mapped[int] = mapped_column(ForeignKey("writers.id"), index=True)
    writer: Mapped[Writer] = relationship(lazy="joined", innerjoin=True)
    title: Mapped[str] = mapped_column(String(180))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), index=True)
    updated: Mapped[int] = mapped_column(BigInteger)

    # Include the previous value in UPDATE even on SQLite, which ignores FOR UPDATE.
    __mapper_args__ = {"version_id_col": updated, "version_id_generator": False}
