"use client";

import { articlePath, matchingArticles } from "./catalog";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { destinations, rooms, type Entry, type Room } from "./zones";
import "./library-drawer.css";

export default function LibraryDrawer({
  articles,
  close,
  open,
  machine,
}: {
  articles: Entry[];
  machine?: {
    selected: number;
    extract: (index: number, query: string) => void;
  };
  close: () => void;
  open: (id: Room) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const { term, results } = matchingArticles(articles, query);
  useLayoutEffect(() => {
    const modal = dialog.current!;
    const previous = document.activeElement;
    modal.showModal();
    search.current?.focus({ preventScroll: true });
    return () => {
      modal.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="st-overlay"
      aria-labelledby="st-library-heading"
      onCancel={close}
      onKeyDown={(event) => {
        // Search inputs can consume Escape to clear the query.
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          close();
          return;
        }
        if (
          !machine ||
          event.nativeEvent.isComposing ||
          event.metaKey ||
          event.altKey ||
          event.ctrlKey
        )
          return;
        const target = event.target;
        if (target === search.current) {
          const first = list.current?.querySelector("a");
          if (event.key === "ArrowDown") {
            event.preventDefault();
            first?.focus();
          } else if (event.key === "Enter" && !event.repeat) {
            event.preventDefault();
            first?.click();
          }
        } else if (
          target instanceof HTMLAnchorElement &&
          list.current?.contains(target)
        ) {
          if (event.code === "KeyF") {
            event.preventDefault();
            if (!event.repeat) target.click();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const next =
              event.key === "ArrowDown"
                ? target.nextElementSibling
                : target.previousElementSibling;
            if (next instanceof HTMLAnchorElement) next.focus();
            else if (event.key === "ArrowUp") search.current?.focus();
          }
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="st-drawer" data-machine={!!machine}>
        <header>
          <h2 id="st-library-heading">{machine ? "Chọn thẻ" : "Thư viện"}</h2>
          <button className="st-close" aria-label="Đóng" onClick={close}>
            ×
          </button>
        </header>
        <label className="st-search">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            type="search"
            placeholder="Tìm tiêu đề hoặc @tác giả…"
            ref={search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Tìm bài viết"
          />
        </label>
        <div className="st-catalog">
          <span role="status">
            {term ? results.length + " / " : ""}
            {articles.length} bài viết
          </span>
          <Link href="/blog">
            Tất cả bài viết <span aria-hidden="true">↗</span>
          </Link>
        </div>
        {machine && (
          <p className="drawer-tip">
            Chọn bài để tay máy trích xuất ngay tại đây.
          </p>
        )}
        <div className="st-articles" key={term} ref={list}>
          {results.map(({ article, number }) => (
            <Link
              prefetch={false}
              key={article.slug}
              aria-current={
                machine?.selected === number - 1 ? "true" : undefined
              }
              onClick={
                machine
                  ? (e) => {
                      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey)
                        return;
                      e.preventDefault();
                      machine.extract(number - 1, query);
                    }
                  : undefined
              }
              href={articlePath(article)}
            >
              <span>{String(number).padStart(2, "0")}</span>
              <div>
                {article.title}
                {article.author && (
                  <small className="contributor">@{article.author}</small>
                )}
              </div>
              {machine ? (
                <small>
                  {machine.selected === number - 1 ? "Đang chọn" : "Lấy thẻ →"}
                </small>
              ) : (
                article.minutes && <small>{article.minutes} phút</small>
              )}
            </Link>
          ))}
          {!results.length && <p>Không tìm thấy bài viết.</p>}
        </div>
        <nav className="st-links" aria-label="Danh mục">
          <div>
            <Link href="/projects">Dự án</Link>
            <Link href="/authors" prefetch={false}>
              Tác giả
            </Link>
            <Link href="/studio">
              Viết bài <span aria-hidden="true">↗</span>
            </Link>
          </div>
          <div>
            <button onClick={() => open("home")}>Toàn cảnh trạm</button>
            {destinations.map((id) => (
              <button key={id} onClick={() => open(id)}>
                {rooms[id].name}
              </button>
            ))}
          </div>
        </nav>
      </section>
    </dialog>
  );
}
