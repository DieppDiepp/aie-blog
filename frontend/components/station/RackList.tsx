import { useLayoutEffect, useRef, useState } from "react";
import type { Entry } from "./zones";
import { articlePath, matchingArticles } from "./catalog";
import "./rack-list.css";

type Props = {
  articles: Entry[];
  failed: boolean;
  previousQuery: string | null;
  selected: number;
  extract: (index: number, query: string) => void;
};
export default function RackList({
  articles,
  failed,
  extract,
  previousQuery,
  selected,
}: Props) {
  // A visitor may flip to another plate in the machine. Keep the filter
  // only if that plate still belongs to its results.
  const [query, setQuery] = useState(() =>
    previousQuery &&
    articles[selected] &&
    matchingArticles([articles[selected]], previousQuery).results.length
      ? previousQuery
      : "",
  );
  const rows = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (previousQuery === null) return;
    const card = rows.current?.querySelector<HTMLAnchorElement>(
      'a[data-slot="' + selected + '"]',
    );
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "nearest" });
  }, [previousQuery, selected]);
  const { term, results } = matchingArticles(articles, query);
  return (
    <section className="rack-list" aria-label="Chọn bài trong kho">
      <label className="rack-filter">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </svg>
        <input
          type="search"
          autoComplete="off"
          aria-label="Tìm bài trong kho"
          placeholder="Tìm bài, @tác giả…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey)
              return;
            if (e.key === "Escape") {
              e.preventDefault();
              if (query) setQuery("");
              else e.currentTarget.blur();
            }
            if (e.key === "Enter" || e.key === "ArrowDown") {
              e.preventDefault();
              const first = rows.current?.querySelector("a");
              if (e.key === "ArrowDown") first?.focus();
              else if (!e.repeat) first?.click();
            }
          }}
        />
        <output aria-label="Số bài phù hợp">
          {term ? results.length + " / " : ""}
          {articles.length} bài
        </output>
      </label>
      <div className="st-articles" key={term} ref={rows}>
        {results.map(({ article, number }) => (
          <a
            key={article.slug}
            data-slot={number - 1}
            href={articlePath(article)}
            onClick={(e) => {
              if (
                failed ||
                e.ctrlKey ||
                e.metaKey ||
                e.shiftKey ||
                e.altKey ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return;
              e.preventDefault();
              extract(number - 1, query);
            }}
          >
            <span>{String(number).padStart(2, "0")}</span>
            <div>
              <strong>{article.title}</strong>
              {article.author && (
                <small className="contributor">@{article.author}</small>
              )}
            </div>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M4 12h16m-7-7 7 7-7 7" />
            </svg>
          </a>
        ))}
        {!results.length && (
          <p role="status">
            {term ? "Không tìm thấy bài viết." : "Kho chưa có bài viết."}
          </p>
        )}
      </div>
    </section>
  );
}
