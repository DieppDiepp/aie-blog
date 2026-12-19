import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Program } from "./concert";
import type { StationSound } from "./sound";
import "./concert.css";
const clock = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
export function ConcertPanel({
  program,
  sound,
  toggleSound,
}: {
  program: Program;
  sound: StationSound;
  toggleSound: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { index, seconds, message, cinematic } = useSyncExternalStore(
    program.subscribe,
    program.status,
    program.status,
  );
  const [hidden, hide] = useState(false);
  const [level, setLevel] = useState(sound.pianoVolume);
  const muted = sound.muted;
  const muteLabel = muted ? "Bật âm thanh" : "Tắt toàn bộ âm thanh";
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, [program]);
  const pick = program.play;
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
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (/^[1-4]$/.test(e.key)) pick(Number(e.key) - 1);
          if (e.code === "KeyC") program.direct();
        }
      }}
    >
      <nav>
        <button
          type="button"
          className="concert-director"
          onClick={program.direct}
          aria-pressed={cinematic}
          aria-label="Cinematic Concert"
          aria-keyshortcuts="C"
          title="Camera theo nhạc (C)"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="1" y="5" width="12" height="10" rx="2" />
            <path d="M13 8l5-3v10l-5-3" />
          </svg>
          <span>Cinematic</span>
          <kbd>C</kbd>
        </button>
        <button onClick={program.angle}>Đổi góc</button>
        <button
          aria-expanded={!hidden}
          onClick={() => {
            program.showList(hidden);
            hide(!hidden);
          }}
        >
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
          <div className="recital-level">
            <button
              type="button"
              aria-label={muteLabel}
              title={muteLabel + " (N)"}
              onClick={toggleSound}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 9h4l5-4v14l-5-4H3Z" />
                {muted ? (
                  <path d="m16 10 5 5m0-5-5 5" />
                ) : (
                  <>
                    <path d="M16 9q2.5 3 0 6" />
                    {level > 50 && <path d="M19 6q5 6 0 12" />}
                  </>
                )}
              </svg>
            </button>
            <label>
              <span>Đàn</span>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={level}
                disabled={muted}
                aria-label="Âm lượng đại dương cầm"
                aria-valuetext={level ? level + "%" : "Tắt"}
                onChange={(e) => {
                  const value = e.target.valueAsNumber;
                  sound.pianoVolume = value;
                  setLevel(value);
                }}
              />
              <output>{muted || !level ? "Tắt" : level + "%"}</output>
            </label>
          </div>
          <footer aria-live="polite">
            {muted
              ? "Bấm biểu tượng loa để bật âm thanh."
              : message ||
                (!level
                  ? "Tăng âm lượng đàn để nghe."
                  : piece
                    ? "Chọn lại bản đang phát để dừng."
                    : "Chọn một bản nhạc để bắt đầu.")}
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
