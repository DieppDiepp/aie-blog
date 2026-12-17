"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { articlePath } from "./catalog";
import { useReadingLog } from "./reading-log";
import { ReadingHistory, ReadingProgress, ResumeArticle } from "./ReadingShelf";
import PublicShelf, { usePublicShelf } from "./PublicShelf";

// Only public post keys are stored. The server and the hydration pass render
// the full library, even when local storage is blocked or corrupt.
const KEY = "aie.library.saved.v1";
const EVENT = "aie:bookmarks";
function read() {
  try {
    return localStorage.getItem(KEY) || "[]";
  } catch {
    return "[]";
  }
}
function parse(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) return value.filter((v) => typeof v === "string");
  } catch {}
  return [];
}
function subscribe(update: () => void) {
  function sync(event: StorageEvent) {
    if (!event.key || event.key === KEY) update();
  }
  window.addEventListener(EVENT, update);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(EVENT, update);
    window.removeEventListener("storage", sync);
  };
}
function useSaved() {
  const raw = useSyncExternalStore<string | null>(subscribe, read, () => null);
  return { slugs: parse(raw ?? "[]"), ready: raw !== null };
}
function Ribbon({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="25"
      viewBox="0 0 21 25"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="M3 2h15v21l-7.5-5L3 23z" />
    </svg>
  );
}
export function Bookmark({ slug }: { slug: string }) {
  const { slugs, ready } = useSaved();
  const saved = slugs.includes(slug);
  const [blocked, setBlocked] = useState(false);
  function toggle() {
    const current = parse(read());
    const next = current.includes(slug)
      ? current.filter((v) => v !== slug)
      : [slug, ...current];
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(EVENT));
      setBlocked(false);
    } catch {
      setBlocked(true);
    }
  }
  const label = saved ? "Bỏ lưu bài viết" : "Lưu bài viết";
  return (
    <>
      <button
        type="button"
        className="read-bookmark"
        disabled={!ready}
        onClick={toggle}
        title={label}
        aria-label={label}
        aria-pressed={saved}
      >
        <Ribbon filled={saved} />
      </button>
      {blocked && (
        <span role="status" className="read-save-error">
          Trình duyệt đang chặn lưu bài trên thiết bị này.
        </span>
      )}
    </>
  );
}
type Row = {
  slug: string;
  number: string;
  title: string;
  summary: string;
  date: string;
  minutes: number;
};
export function LibraryShelf({ posts }: { posts: Row[] }) {
  const [filter, setFilter] = useState<"all" | "reading" | "saved">("all");
  const { slugs: saved, ready } = useSaved();
  const feed = usePublicShelf();
  const log = useReadingLog();

  // Resolve even local history against the current public catalog. A stale
  // mark must never produce its own URL or reveal an unpublished title.
  const catalog = new Map(
    [...posts, ...feed.items].map((p) => [p.slug, p] as const),
  );
  const history = log.marks.flatMap((mark) => {
    const post = catalog.get(mark.slug);
    if (!post) return [];
    const href = "storyId" in post ? articlePath(post) : "/blog/" + post.slug;
    return [{ ...mark, title: post.title, href }];
  });
  const progress = new Map(history.map((mark) => [mark.slug, mark.percent]));
  const latest = history.find((mark) => mark.percent < 100);
  const unfinished = log.marks.filter((mark) => mark.percent < 100);
  const reading = filter === "reading";
  const keys = reading
    ? unfinished.map((mark) => mark.slug)
    : filter === "saved"
      ? saved
      : null;
  const waiting =
    feed.status !== "ready" &&
    keys?.some((key) => key.startsWith("community:"));
  const collection = keys ? posts.filter((p) => keys.includes(p.slug)) : posts;
  const community = keys
    ? feed.items.filter((p) => keys.includes(p.slug))
    : feed.items;
  const savedCount = [...catalog.keys()].filter((key) =>
    saved.includes(key),
  ).length;

  return (
    <>
      {filter === "all" && latest && <ResumeArticle entry={latest} />}
      <div className="shelf-tools">
        <div
          className="shelf-switch"
          role="group"
          aria-label="Lọc bài trong thư viện"
        >
          <button
            type="button"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            Tất cả
          </button>
          <button
            type="button"
            disabled={!log.ready}
            aria-pressed={reading}
            onClick={() => setFilter("reading")}
          >
            Đang đọc
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-pressed={filter === "saved"}
            onClick={() => setFilter("saved")}
          >
            <Ribbon filled={filter === "saved"} /> Đã lưu ({savedCount})
          </button>
        </div>
        <ReadingHistory log={log} entries={history} />
      </div>
      {keys && !collection.length && !community.length && !waiting && (
        <p className="shelf-empty" role="status">
          {reading
            ? log.enabled
              ? "Chưa có bài đọc dở trên thiết bị này."
              : "Đã tạm dừng lưu tiến độ. Bạn có thể bật lại trong Lịch sử đọc."
            : "Chưa có bài đã lưu. Bấm biểu tượng dấu trang khi đọc để lưu bài trên thiết bị này."}
        </p>
      )}
      {collection.map((p) => (
        <Link
          key={p.slug}
          href={"/blog/" + p.slug + (reading ? "#aie-read" : "")}
          className="shelf"
        >
          <small>{p.number}</small>
          <div>
            <h2>{p.title}</h2>
            <p>{p.summary}</p>
            <ReadingProgress percent={progress.get(p.slug)} />
          </div>
          <time>
            {p.date} / {p.minutes} phút
          </time>
        </Link>
      ))}
      {(!keys || community.length > 0 || waiting) && (
        <PublicShelf
          feed={feed}
          entries={community}
          showSubmit={!keys}
          resume={reading}
          progress={progress}
        />
      )}
    </>
  );
}
