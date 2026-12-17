import Link from "next/link";
import { useRef, useState } from "react";
import {
  forgetReading,
  setTracking,
  type ReadingMark,
  type useReadingLog,
} from "./reading-log";
import "./reading-shelf.css";

type HistoryEntry = ReadingMark & { title: string; href: string };

export function ReadingProgress({ percent }: { percent?: number }) {
  if (percent === undefined) return null;
  return (
    <span className="shelf-progress" data-percent={percent}>
      {percent === 100 ? (
        <>
          <span aria-hidden="true">✓</span> Đã đọc xong
        </>
      ) : (
        <>
          <span aria-hidden="true">
            <i style={{ width: percent + "%" }} />
          </span>
          Đã đọc {percent}%
        </>
      )}
    </span>
  );
}

// The carriage on the brass rail follows the last line read.
function Cartridge({ percent }: { percent: number }) {
  return (
    <svg
      className="shelf-cartridge"
      viewBox="0 0 232 158"
      aria-hidden="true"
      stroke="#683612"
      strokeWidth="1"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id="file-brass">
          <stop stopColor="#623817" />
          <stop offset=".14" stopColor="#e8aa54" />
          <stop offset=".32" stopColor="#fff6d8" />
          <stop offset=".48" stopColor="#f6bc60" />
          <stop offset=".82" stopColor="#995014" />
          <stop offset="1" stopColor="#4a270f" />
        </linearGradient>
        <linearGradient id="file-amber" x2=".48" y2="1">
          <stop stopColor="#ffdf7f" />
          <stop offset=".32" stopColor="#fc9a19" />
          <stop offset=".72" stopColor="#af4100" />
          <stop offset="1" stopColor="#ffac13" />
        </linearGradient>
        <radialGradient id="file-shadow">
          <stop stopColor="#893800" stopOpacity=".55" />
          <stop offset="1" stopColor="#da8410" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse
        cx="110"
        cy="137"
        rx="110"
        ry="19"
        fill="url(#file-shadow)"
        stroke="none"
      />
      <g transform="translate(26 22) skewY(-6)">
        <path
          d="M14 106V29L36 4h14l-6 107zm130 0 20-65 30-15-13 82z"
          fill="#efcc94"
        />
        <path
          d="M19 104V32L33 16v87zm139-2 11-55 18-11-13 68z"
          fill="#462719"
        />
        <path
          d="M40 107V22L124 1l6 5v100M45 107V27L150 9l6 5v94"
          fill="url(#file-amber)"
          fillOpacity=".72"
          stroke="#da7100"
        />
        <path d="M44 25h117l6 6v69l-8 8H44z" fill="url(#file-amber)" />
        <g stroke="#fff0b0" fill="none">
          <path d="M49 28h110l5 5v65l-7 7H49zM54 45h100M54 96h100" />
          <path d="M57 40l4-8m1 8 4-8m1 8 4-8" strokeWidth="3" />
          <path d="M123 36h29M126 39h26M56 80h13l6-6h12m68-13h-14l-8 8h-10" />
          <g strokeWidth="1.6">
            <path d="M105 61q-10-8-20-6v26q9-2 20 6 10-8 20-6V55q-10-2-20 6v26" />
            <path d="M81 61v24q15 0 24 5 9-5 24-5V61m-38 2 9 3m-9 3 9 3m-9 3 9 3m16-12 11-4m-11 10 11-4" />
          </g>
        </g>
        <g fill="url(#file-brass)">
          <rect x="33" y="18" width="13" height="93" rx="4" />
          <rect x="30" y="29" width="19" height="14" rx="2" />
          <rect x="30" y="82" width="19" height="14" rx="2" />
          <rect x="160" y="49" width="10" height="31" rx="2" />
        </g>
        <path
          d="M3 107l12-8h15l10 7h117l12-8h14l8 8v20l-8 6H13l-10-9z"
          fill="#40261b"
        />
        <path d="M10 108h21l10 4h119l8-5h16v20l-6 3H17l-7-5z" fill="#f6d9ab" />
        <path d="M20 108v21m9-21v21m140-21v21m8-21v21" strokeWidth="5" />
        <rect x="39" y="116" width="120" height="9" rx="2" fill="#412419" />
        <path
          d="M49 120h100"
          stroke="#a27445"
          strokeDasharray="1 4"
          strokeWidth="5"
        />
        <path d={"M49 120h" + percent} stroke="#ffb011" strokeWidth="4" />
        <rect
          x={45 + percent}
          y="113"
          width="8"
          height="14"
          rx="1"
          fill="url(#file-brass)"
        />
      </g>
    </svg>
  );
}

export function ResumeArticle({ entry }: { entry: HistoryEntry }) {
  return (
    <Link
      className="shelf-resume"
      prefetch={false}
      href={entry.href + "#aie-read"}
    >
      <span className="resume-caption">
        Đọc tiếp <span aria-hidden="true">↗</span>
      </span>
      <h2>{entry.title}</h2>
      <ReadingProgress percent={entry.percent} />
      <Cartridge percent={entry.percent} />
    </Link>
  );
}

export function ReadingHistory({
  log,
  entries,
}: {
  log: ReturnType<typeof useReadingLog>;
  entries: HistoryEntry[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [blocked, setBlocked] = useState(false);

  function clear() {
    if (
      window.confirm(
        "Xóa toàn bộ lịch sử đọc trên thiết bị này? Các bài đã lưu vẫn được giữ lại.",
      )
    ) {
      const ok = forgetReading();
      setBlocked(!ok);
      if (ok) close.current?.focus();
    }
  }
  return (
    <>
      <button
        type="button"
        className="history-open"
        disabled={!log.ready}
        title="Lịch sử đọc"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M3 4v6h6M3 10a9 9 0 1 1 1 7m8-10v6l4 2" />
        </svg>
        <span>Lịch sử đọc</span>
      </button>
      <dialog
        ref={dialog}
        className="shelf-history"
        aria-labelledby="history-title"
        onClose={() => setBlocked(false)}
      >
        <header>
          <h2 id="history-title">Lịch sử đọc</h2>
          <button
            type="button"
            ref={close}
            aria-label="Đóng lịch sử đọc"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </header>
        <label>
          <input
            type="checkbox"
            className="history-tracking"
            checked={log.enabled}
            onChange={(event) => setBlocked(!setTracking(event.target.checked))}
          />
          Lưu tiến độ đọc
        </label>
        <p>
          Tiến độ chỉ lưu trên thiết bị này. Khi tắt, lịch sử cũ và các bài đã
          lưu vẫn được giữ lại.
        </p>
        {blocked && (
          <p role="alert">Trình duyệt không cho phép cập nhật lịch sử đọc.</p>
        )}
        {entries.length ? (
          <ul>
            {entries.map((entry) => (
              <li key={entry.slug}>
                <div>
                  {entry.title}
                  <ReadingProgress percent={entry.percent} />
                </div>
                <button
                  type="button"
                  className="history-forget"
                  data-slug={entry.slug}
                  aria-label={"Xóa khỏi lịch sử đọc " + entry.title}
                  onClick={(event) => {
                    const row = event.currentTarget.closest("li");
                    const next =
                      row?.nextElementSibling ?? row?.previousElementSibling;
                    const ok = forgetReading(entry.slug);
                    setBlocked(!ok);
                    if (ok)
                      (next?.querySelector("button") ?? close.current)?.focus();
                  }}
                >
                  Xóa
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">
            {log.marks.length
              ? "Chưa có bài nào hiển thị."
              : "Lịch sử đọc đang trống."}
          </p>
        )}
        <button
          type="button"
          className="history-clear"
          disabled={!log.marks.length}
          onClick={clear}
        >
          Xóa toàn bộ lịch sử
        </button>
      </dialog>
    </>
  );
}
