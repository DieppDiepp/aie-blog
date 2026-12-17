import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { articlePath } from "./catalog";
import type { LeafSession } from "./grove";
import "./leaf-book.css";

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={back ? { transform: "rotate(180deg)" } : undefined}
    >
      <path d="M3 12h17m-7-7 7 7-7 7" />
    </svg>
  );
}
export function LeafBook({ session }: { session: LeafSession }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mount = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ pointer: number; x: number; moved: boolean } | null>(
    null,
  );
  const [index, select] = useState(0);
  const { choices, close, send } = session;
  const { entry, percent } = choices[index];
  const unfinished = percent !== undefined && percent > 0 && percent < 100;
  function page(dir: number) {
    if (choices.length <= 1) return;
    const next = (index + dir + choices.length) % choices.length;
    select(next);
    session.change(next, dir);
  }
  useLayoutEffect(() => {
    const el = dialog.current!,
      object = mount.current!;
    el.showModal();
    const layout = () => {
      const frame = el.getBoundingClientRect();
      const box = object.getBoundingClientRect();
      if (!frame.width || !frame.height) return;
      session.place(
        (2 * (box.left - frame.left) + box.width) / frame.width - 1,
        1 - (2 * (box.top - frame.top) + box.height) / frame.height,
        Math.min(box.width, box.height) / frame.height,
      );
    };
    layout();
    const watch = new ResizeObserver(layout);
    watch.observe(object);
    watch.observe(el);
    el.addEventListener("scroll", layout);
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", layout);
      el.close();
    };
  }, [session]);
  function key(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation();
    if (e.metaKey || e.altKey || e.ctrlKey || e.nativeEvent.isComposing) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.code === "KeyQ") {
      e.preventDefault();
      if (!e.repeat) page(e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.code === "KeyF") {
      e.preventDefault();
      if (!e.repeat) send(entry);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="st-leaf"
      aria-label="Lá sách dưới cây cổ thụ"
      onKeyDown={key}
      onWheel={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <button
        className="lf-close"
        aria-label="Trở lại dưới tán cây"
        title="Trở lại (Esc)"
        onClick={close}
      >
        <svg width="20" height="20" aria-hidden="true" viewBox="0 0 20 20">
          <path
            d="m4 4 12 12M4 16 16 4"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </svg>
      </button>
      <div className="lf-field">
        <button
          ref={mount}
          className="lf-dial"
          aria-label="Xoay chiếc lá"
          onClick={(e) => {
            if (!e.detail) session.turn(Math.PI / 3);
          }}
          onPointerDown={(e) => {
            if (drag.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { pointer: e.pointerId, x: e.clientX, moved: false };
          }}
          onPointerMove={(e) => {
            if (drag.current?.pointer !== e.pointerId) return;
            const by = e.clientX - drag.current.x;
            if (by) {
              session.turn(by * 0.017);
              drag.current.moved = true;
            }
            drag.current.x = e.clientX;
          }}
          onPointerUp={(e) => {
            if (drag.current?.pointer === e.pointerId && !drag.current.moved)
              session.turn(Math.PI / 3);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        <small>
          <svg width="28" height="17" viewBox="0 0 30 17" aria-hidden="true">
            <path
              d="M11 11C-2 10-1 3 15 3c16 0 17 7 4 8M8 7l4 4-5 3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          Kéo để xoay lá
        </small>
      </div>
      <div className="lf-paper">
        <div className="lf-kicker">
          <svg
            width="34"
            height="32"
            viewBox="0 0 34 32"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M6 29 26 6m-15 17C6 9 19 4 30 3c-1 10-3 23-19 20m4-5v-6m3 2h6M5 6v7M1.5 9.5h7" />
          </svg>
          <span>Góc đọc dưới tán cây</span>
        </div>
        <div
          className="lf-copy"
          aria-live="polite"
          aria-atomic="true"
          key={entry.slug}
        >
          <p>
            {percent === undefined
              ? "Gợi ý hôm nay"
              : percent === 100
                ? "Đã đọc xong"
                : "Đã đọc " + percent + "%"}
            {entry.minutes != null && <span>{entry.minutes} phút đọc</span>}
          </p>
          <h2>{entry.title}</h2>
          <span className="lf-by">
            {entry.author ? "@" + entry.author : "AI Engineer Blog"}
          </span>
        </div>
        <div className="lf-options">
          <button
            className="lf-send"
            onClick={() => send(entry)}
            aria-keyshortcuts="F"
          >
            <kbd>F</kbd>Trích xuất bài <Arrow />
          </button>
          <a href={articlePath(entry) + (unfinished ? "#aie-read" : "")}>
            {unfinished ? "Đọc tiếp" : "Đọc ngay"}
          </a>
        </div>
        {choices.length > 1 && (
          <div className="lf-pages">
            <button
              onClick={() => page(-1)}
              aria-label="Lá trước"
              aria-keyshortcuts="ArrowLeft"
            >
              <Arrow back />
            </button>
            <span>
              Lá {String(index + 1).padStart(2, "0")} <i>/</i>{" "}
              {String(choices.length).padStart(2, "0")}
            </span>
            <button
              onClick={() => page(1)}
              aria-label="Lá tiếp theo"
              aria-keyshortcuts="ArrowRight"
            >
              <Arrow />
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
