import { useRef, type Ref, type MouseEvent, type PointerEvent } from "react";
import type { Look } from "./look";
import "./walk-controls.css";

// Browsers can suppress click for a second finger while the first is
// steering. Fire on touch-down, then discard only the compatibility click.
function useAction(action: () => void) {
  const touched = useRef(false);
  return {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      touched.current = e.pointerType === "touch" || e.pointerType === "pen";
      if (touched.current) {
        e.preventDefault();
        action();
      }
    },
    onClick(e: MouseEvent<HTMLButtonElement>) {
      if (!touched.current || !e.detail) action();
      touched.current = false;
    },
  };
}

type Props = {
  look: Look;
  near: boolean;
  guiding: boolean;
  back: () => void;
  approach: () => void;
  scenic: () => void;
  journal: () => void;
  jump: () => void;
  jumpKey: Ref<HTMLButtonElement>;
  dash: () => void;
  dashKey: Ref<HTMLButtonElement>;
  lens: Ref<HTMLOutputElement>;
};
export default function WalkControls({
  look,
  near,
  guiding,
  back,
  approach,
  scenic,
  journal,
  dash,
  dashKey,
  jump,
  jumpKey,
  lens,
}: Props) {
  const jumpHandlers = useAction(jump);
  const dashHandlers = useAction(dash);
  return (
    <>
      <output className="wc-lens" ref={lens} aria-label="Độ phóng đại" hidden>
        100%
      </output>
      <div className="st-hud st-walking">
        <div className="wc-actions">
          {look !== "free" && (
            <span className="wc-options-hint">
              <kbd>O</kbd> Điều khiển
            </span>
          )}
          <button className="st-back" onClick={back}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12H4m7-7-7 7 7 7" />
            </svg>
            Toàn cảnh
          </button>
          {!guiding && !near && look === "free" && (
            <button className="st-autowalk" onClick={approach}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 20c0-8 13-1 13-9M14 8a3 3 0 1 1 6 0 3 3 0 1 1-6 0ZM5 11V3m-4 4h8" />
              </svg>
              Đến lõi
            </button>
          )}
        </div>
        <div className="wc-help" aria-label="Điều khiển">
          <span className="wc-drive">
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd>
            <b>Chạy</b>
            <b>
              <kbd>X</kbd> Dừng
            </b>
          </span>
          <span>
            <kbd>Alt</kbd> Giữ để trỏ
          </span>
          <span>
            <kbd>C</kbd> {look === "free" ? "Xoay camera" : "Thả chuột"}
          </span>
          <button
            type="button"
            lang="en"
            className="wc-cinema"
            onClick={scenic}
            title="Cinematic View (H)"
            aria-keyshortcuts="H"
            aria-label="Cinematic View"
          >
            <kbd>H</kbd>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <rect x="2" y="4" width="20" height="16" rx="3" />
              <path d="m10 9 5 3-5 3Z" fill="currentColor" />
            </svg>
            <b>Cinematic View</b>
          </button>
          <button
            type="button"
            className="wc-cinema wc-journal"
            onClick={journal}
            title="Mở sổ đọc tại chỗ (J)"
            aria-label="Mở sổ đọc tại chỗ"
            aria-keyshortcuts="J"
          >
            <kbd>J</kbd>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M16 4v7l1.5-1.5L19 11V4" />
            </svg>
            <b>Đọc bài</b>
          </button>
          <span title="Có thể dùng phím + và −">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="5" y="2" width="14" height="20" rx="7" />
              <path d="M12 6v5" />
            </svg>
            {near ? "Cuộn để chọn" : "Cuộn để thu phóng"}
          </span>
        </div>
        <div className="wc-dash-pad">
          <button
            className="wc-jump"
            ref={jumpKey}
            aria-label="Nhảy"
            aria-keyshortcuts="Space"
            {...jumpHandlers}
          >
            <kbd>Space</kbd>
            <svg viewBox="0 0 30 30" aria-hidden="true">
              <path d="m5 13 10-8 10 8m-17 5 7-6 7 6M6 25h18" />
            </svg>
            Nhảy
          </button>
          <span className="wc-mouse">Chuột phải</span>
          <button
            className="st-dash"
            aria-label="Lướt"
            title="Chuột phải · Lướt 2 lần, giữ để chạy nhanh"
            data-charges="2"
            ref={dashKey}
            {...dashHandlers}
          >
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <rect
                className="wc-ring"
                x="2"
                y="2"
                width="44"
                height="44"
                rx="3"
                pathLength="100"
              />
              <path
                d="M8 24h13m-5-8 8 8-8 8m10-16 8 8-8 8"
                strokeWidth="2.6"
              />
            </svg>
            <i aria-hidden="true" className="wc-charges" />
            Lướt
          </button>
        </div>
      </div>
      <div className="wc-tour" aria-hidden="true">
        {guiding ? (
          "Chạm tên đích để dừng"
        ) : (
          <>
            <span className="walk-tap">Chạm để đi · </span>Kéo để xoay · Giữ
            Lướt để chạy nhanh
          </>
        )}
      </div>
    </>
  );
}
