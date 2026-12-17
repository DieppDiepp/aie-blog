import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { Entry } from "./zones";
import { articlePath } from "./catalog";
import { guideNote, type Host } from "./crew";
import "./crew-talk.css";

type Guide = Pick<Host, "name" | "role" | "color" | "line" | "id">;

function Insignia({ id }: Pick<Guide, "id">) {
  return (
    <svg
      className="ct-seal"
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle
        cx="32"
        cy="32"
        r="29"
        fill="currentColor"
        fillOpacity=".08"
        strokeWidth="1"
      />
      <circle cx="32" cy="32" r="25" strokeDasharray="1 4.24" opacity=".5" />
      <path
        d="M32 0l4 4-4 4-4-4zM32 56l4 4-4 4-4-4z"
        fill="#ffdb96"
        stroke="none"
      />
      {id === "sach" ? (
        <>
          <path d="M16 26v17q9-2 16 3 7-5 16-3V26" />
          <path
            d="M20 22q8 0 12 5 4-5 12-5v17q-7 0-12 4-5-4-12-4zM32 27v16"
            fill="currentColor"
            fillOpacity=".18"
          />
          <path d="M24 29l4 1.5M24 34l4 1.5M36 30.5l4-1.5M36 35.5l4-1.5" />
          <path
            d="M32 12l1.5 4.5L38 18l-4.5 1.5L32 24l-1.5-4.5L26 18l4.5-1.5z"
            fill="#ffdb96"
            stroke="none"
          />
        </>
      ) : id === "may" ? (
        <>
          <path
            d="M28 14h8l1 5 4 2 5-2 4 7-4 4v4l4 4-4 7-5-2-4 2-1 5h-8l-1-5-4-2-5 2-4-7 4-4v-4l-4-4 4-7 5 2 4-2z"
            fill="currentColor"
            fillOpacity=".14"
          />
          <circle cx="32" cy="32" r="9.5" />
          <path d="M34 24l-8 10h5l-1 6 8-10h-5z" fill="#ffdb96" stroke="none" />
        </>
      ) : (
        <>
          <circle
            cx="32"
            cy="32"
            r="12"
            fill="currentColor"
            fillOpacity=".18"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="21"
            ry="5"
            transform="rotate(-28 32 32)"
          />
          <path d="M19 16v8m-4-4h8m21 21v6m-3-3h6" />
          <path
            d="M43 10l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"
            fill="#ffdb96"
            stroke="none"
          />
        </>
      )}
    </svg>
  );
}

export default function CrewTalk({
  guide,
  articles,
  close,
  extract,
  tick,
}: {
  guide: Guide;
  articles: Entry[];
  close: () => void;
  extract: (article: Entry) => void;
  tick: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [slug, select] = useState(articles[0]?.slug);
  const choices = articles.slice(0, 3);
  const index = Math.max(
    0,
    choices.findIndex((article) => article.slug === slug),
  );
  const current = choices[index];

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>("input:checked")?.focus();
    return () => el.close();
  }, []);

  function key(event: KeyboardEvent<HTMLDialogElement>) {
    // The walk controls listen on window, even while a native dialog is open.
    event.stopPropagation();
    if (
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.nativeEvent.isComposing
    )
      return;
    const next = event.code === "KeyQ" || event.key === "ArrowDown";
    if (current && (next || event.key === "ArrowUp")) {
      event.preventDefault();
      const target =
        (index + (next ? 1 : -1) + choices.length) % choices.length;
      const radio = event.currentTarget.querySelectorAll("input")[target];
      radio.focus();
      radio.click();
    } else if (
      event.code === "KeyF" ||
      (event.key === "Enter" && event.target instanceof HTMLInputElement)
    ) {
      event.preventDefault();
      if (!event.repeat && current) extract(current);
    }
  }

  return (
    <dialog
      className="st-talk"
      ref={dialog}
      aria-labelledby="ct-name"
      aria-describedby="ct-line"
      style={{ "--ct-tone": guide.color } as CSSProperties}
      onKeyDown={key}
      onWheel={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="ct-panel">
        <div className="ct-speaker">
          <div className="ct-heading">
            <Insignia id={guide.id} />
            <h2 id="ct-name">
              {guide.name}
              <span>{guide.role}</span>
            </h2>
            <button
              type="button"
              aria-label="Kết thúc trò chuyện"
              title="Rời đi (Esc)"
              onClick={close}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <path
                  d="M4 4l12 12M4 16L16 4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
          <p id="ct-line" aria-live="polite">
            {guideNote(guide, current)}
          </p>
          <div className="ct-keys" aria-hidden="true">
            {choices.length > 1 && (
              <>
                <kbd>↑↓</kbd>
                <kbd>Q</kbd> Chọn bài
              </>
            )}
            <kbd>Esc</kbd> Rời đi
          </div>
        </div>
        {current ? (
          <div className="ct-picks" role="group" aria-label="Bài viết gợi ý">
            <div className="ct-options">
              {choices.map((article) => (
                <label key={article.slug}>
                  <input
                    type="radio"
                    name="ct-article"
                    checked={current.slug === article.slug}
                    onChange={() => {
                      select(article.slug);
                      tick();
                    }}
                  />
                  <span>{article.title}</span>
                  {article.minutes != null && (
                    <small>{article.minutes} phút</small>
                  )}
                </label>
              ))}
            </div>
            <div className="ct-actions">
              <a
                className="ct-read"
                href={articlePath(current)}
                title={current.title}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                  strokeLinejoin="round"
                >
                  <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14" />
                </svg>
                Đọc ngay
              </a>
              <button
                type="button"
                className="ct-send"
                title="Gửi đến máy trích xuất"
                onClick={() => extract(current)}
              >
                <kbd>F</kbd> Trích xuất
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                >
                  <path
                    d="M2 10h15m-6-6 6 6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        ) : (
          <p>Chưa có bài viết để gợi ý.</p>
        )}
      </div>
    </dialog>
  );
}
