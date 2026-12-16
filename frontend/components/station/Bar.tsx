"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import "./reader.css";

export default function Bar() {
  const path = usePathname();
  const [open, set] = useState(false);
  useEffect(() => set(false), [path]);
  if (path === "/") return null;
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
          ["/authors/nguyen", "Tác giả"],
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
