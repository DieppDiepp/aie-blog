"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { storyKey } from "./catalog";
import { Bookmark } from "./Bookmarks";
import "./reader.css";
import ReadingType from "./ReadingType";

export default function Bar() {
  const path = usePathname();
  const [open, set] = useState(false);
  useEffect(() => set(false), [path]);
  if (path === "/" || path === "/studio" || path === "/graph") return null;
  const story = path.match(/^\/community\/([1-9]\d*)$/)?.[1];
  const slug = story
    ? storyKey(Number(story))
    : path.match(/^\/blog\/([^/]+)$/)?.[1];
  if (slug)
    return (
      <header className="reader-bar reading-bar" id="top">
        <Link href="/" className="reader-brand">
          <i />
          AI ENGINEER BLOG
        </Link>
        <nav aria-label="Điều hướng bài viết">
          <Link href="/blog" className="read-library" aria-label="Thư viện">
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M3 4h4v16H3z M10 4h3v16h-3z M16 5l3-1 3 15-3 1z" />
            </svg>
            <span>Thư viện</span>
          </Link>
          <Link href="/#walk" className="read-return">
            ← Về trạm
          </Link>
          <ReadingType />
          <Bookmark key={slug} slug={slug} />
        </nav>
      </header>
    );
  return (
    <header className="reader-bar" id="top">
      <Link className="reader-brand" href="/">
        <i />
        AI ENGINEER BLOG
      </Link>
      <nav data-open={open}>
        {[
          ["/blog", "Bài viết"],
          ["/projects", "Dự án"],
          ["/topics", "Chủ đề"],
          ["/graph", "Bản đồ"],
          ["/authors", "Tác giả"],
          ["/studio", "Viết bài"],
        ].map(([url, name]) => (
          <Link
            key={url}
            href={url}
            onClick={() => set(false)}
            aria-current={path.startsWith(url) ? "page" : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
      <Link href="/#core" className="reader-return">
        ← Về trạm
      </Link>
      <button
        aria-label="Danh mục"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {open ? "×" : "☰"}
      </button>
    </header>
  );
}
