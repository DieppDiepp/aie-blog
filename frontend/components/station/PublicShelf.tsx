"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { parseFeed, articlePath, type Contribution } from "./catalog";
import { formatDotDate } from "../../lib/format";

export function usePublicShelf() {
  const [items, setItems] = useState<Contribution[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    const timeout = setTimeout(() => controller.abort(), 8000);
    async function load() {
      try {
        const res = await fetch("/api/studio/public", {
          cache: "no-store",
          credentials: "omit",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const records = parseFeed(await res.json());
        if (alive) {
          setItems(records);
          setStatus("ready");
        }
      } catch {
        if (alive) setStatus("error");
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      alive = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  function retry() {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }
  return { items, status, retry };
}

type Props = {
  feed: ReturnType<typeof usePublicShelf>;
  savedOnly: boolean;
  saved: string[];
};
export default function PublicShelf({ feed, savedOnly, saved }: Props) {
  const { status, items, retry } = feed;
  const entries = savedOnly
    ? items.filter((post) => saved.includes(post.slug))
    : items;
  if (
    savedOnly &&
    !entries.length &&
    (status === "ready" || !saved.some((k) => k.startsWith("community:")))
  )
    return null;
  return (
    <section className="public-shelf" aria-label="Bài cộng tác">
      <div className="public-shelf-head">
        <h2>Bài cộng tác</h2>
        {!savedOnly && <Link href="/studio">Gửi bài ↗</Link>}
      </div>
      {status === "error" ? (
        <p role="status">
          Chưa tải được bài cộng tác. <button onClick={retry}>Thử lại</button>
        </p>
      ) : status === "loading" ? (
        <p role="status">Đang tải bài cộng tác…</p>
      ) : !entries.length ? (
        <p>Chưa có bài cộng tác được đăng.</p>
      ) : null}
      {entries.map((p) => (
        <Link
          prefetch={false}
          key={p.slug}
          className="shelf"
          href={articlePath(p)}
        >
          <small>#{p.storyId}</small>
          <div>
            <h2>{p.title}</h2>
            <p>@{p.author}</p>
          </div>
          <time dateTime={new Date(p.updated).toISOString()}>
            {formatDotDate(new Date(p.updated).toISOString())}
            {p.minutes ? " / " + p.minutes + " phút" : ""}
          </time>
        </Link>
      ))}
    </section>
  );
}
