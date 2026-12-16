"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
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
  const [only, setOnly] = useState(false);
  const { slugs: saved, ready } = useSaved();
  const feed = usePublicShelf();
  const savedPublic = feed.items.filter((item) =>
    saved.includes(item.slug),
  ).length;
  const waiting =
    feed.status !== "ready" &&
    saved.some((key) => key.startsWith("community:"));
  const collection = posts.filter((p) => saved.includes(p.slug));
  return (
    <>
      <div
        className="shelf-switch"
        role="group"
        aria-label="Lọc bài trong thư viện"
      >
        <button
          type="button"
          aria-pressed={!only}
          onClick={() => setOnly(false)}
        >
          Tất cả
        </button>
        <button
          type="button"
          disabled={!ready}
          aria-pressed={only}
          onClick={() => setOnly(true)}
        >
          <Ribbon filled={only} /> Đã lưu ({collection.length + savedPublic})
        </button>
      </div>
      {only && !collection.length && !savedPublic && !waiting && (
        <p className="shelf-empty">
          Chưa có bài đã lưu. Bấm biểu tượng dấu trang khi đọc để lưu bài trên
          thiết bị này.
        </p>
      )}
      {(only ? collection : posts).map((p) => (
        <Link key={p.slug} href={"/blog/" + p.slug} className="shelf">
          <small>{p.number}</small>
          <div>
            <h2>{p.title}</h2>
            <p>{p.summary}</p>
          </div>
          <time>
            {p.date} / {p.minutes} phút
          </time>
        </Link>
      ))}
      <PublicShelf feed={feed} savedOnly={only} saved={saved} />
    </>
  );
}
