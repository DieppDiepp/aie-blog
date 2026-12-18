import { useEffect, useRef, useState } from "react";
import type { Program } from "./concert";
import "./concert.css";
const clock = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
export function ConcertPanel({
  program,
  muted,
  toggleSound,
}: {
  program: Program;
  muted: boolean;
  toggleSound: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [{ index, seconds, message }, set] = useState(program.status);
  const [hidden, hide] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, [program]);
  useEffect(() => {
    if (index < 0) return;
    const timer = window.setInterval(() => {
      const status = program.status();
      set((old) =>
        old.index === status.index &&
        old.seconds === status.seconds &&
        old.message === status.message
          ? old
          : status,
      );
    }, 400);
    return () => clearInterval(timer);
  }, [program, index]);
  function pick(i: number) {
    program.play(i);
    set(program.status());
  }
  const piece = program.pieces[index];
  return (
    <dialog
      className="st-concert"
      ref={ref}
      aria-label="Sân khấu quỹ đạo"
      onCancel={(e) => {
        e.preventDefault();
        program.close();
      }}
      onKeyDown={(e) => {
        if (
          !e.repeat &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          /^[1-4]$/.test(e.key)
        )
          pick(Number(e.key) - 1);
      }}
    >
      <nav>
        <button onClick={program.angle}>Đổi góc</button>
        <button aria-expanded={!hidden} onClick={() => hide(!hidden)}>
          {hidden ? "Bản nhạc" : "Ẩn danh sách"}
        </button>
        <button onClick={program.close}>
          Rời đàn <kbd>Esc</kbd>
        </button>
      </nav>
      {!hidden && (
        <section>
          <header>
            <svg
              width="46"
              height="24"
              viewBox="0 0 46 24"
              fill="none"
              stroke="currentColor"
            >
              <ellipse
                cx="23"
                cy="12"
                rx="22"
                ry="5"
                transform="rotate(-20 23 12)"
              />
              <circle cx="23" cy="12" r="10" />
              <path
                d="m23 6 1 5 4 1-4 1-1 5-1-5-4-1 4-1Z"
                fill="currentColor"
              />
            </svg>
            SÂN KHẤU QUỸ ĐẠO
          </header>
          <h2>Giữa biển mây</h2>
          {program.pieces.map((p, i) => (
            <button
              className="recital-track"
              key={p.title}
              onClick={() => pick(i)}
              aria-pressed={index === i}
            >
              <i>{index === i ? "■" : "0" + (i + 1)}</i>
              <span>
                {p.title}
                <small>{p.composer}</small>
              </span>
              <time>{clock(p.duration)}</time>
            </button>
          ))}
          <footer aria-live="polite">
            {muted ? (
              <button className="recital-enable" onClick={toggleSound}>
                Bật âm thanh
              </button>
            ) : (
              message ||
              (piece
                ? "Chọn lại bản đang phát để dừng."
                : "Chọn một bản nhạc để bắt đầu.")
            )}
          </footer>
        </section>
      )}
      {piece && (
        <div className="recital-now">
          <span>{piece.title}</span>
          <time>{clock(seconds)}</time>
          <progress aria-label="Tiến độ" value={seconds} max={piece.duration} />
        </div>
      )}
    </dialog>
  );
}
