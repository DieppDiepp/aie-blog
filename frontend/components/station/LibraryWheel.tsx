"use client";

import { useRef, type RefObject } from "react";
import type { Entry } from "./zones";
import "./library-wheel.css";

import type { WheelControls } from "./library-session";

export default function LibraryWheel({
  entries,
  index,
  controls,
}: {
  entries: Entry[];
  index: number;
  controls: RefObject<WheelControls | null>;
}) {
  const touch = useRef<{ x: number; y: number; id: number } | null>(null);
  const last = useRef(-Infinity);
  const current = entries[index];
  const number = (n: number) => String(n).padStart(2, "0");
  return (
    <section className="library-wheel" aria-label="Kệ xoay thư viện">
      <div
        className="wheel-glass"
        aria-hidden
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onLostPointerCapture={() => {
          touch.current = null;
        }}
        onPointerCancel={() => {
          touch.current = null;
        }}
        onPointerUp={(e) => {
          const start = touch.current;
          if (!start || start.id !== e.pointerId) return;
          touch.current = null;
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (Math.abs(dx) > 27 && Math.abs(dx) > Math.abs(dy))
            controls.current?.step(dx < 0 ? 1 : -1);
          else if (Math.hypot(dx, dy) < 8)
            controls.current?.pick(e.clientX, e.clientY);
        }}
        onWheel={(e) => {
          e.stopPropagation();
          const delta =
            Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          if (!delta || e.ctrlKey || e.metaKey) return;
          if (e.timeStamp - last.current > 170)
            controls.current?.step(delta > 0 ? 1 : -1);
          last.current = e.timeStamp;
        }}
      />
      <div className="wheel-tools">
        <button
          type="button"
          onClick={() => controls.current?.close()}
          aria-keyshortcuts="Escape"
        >
          ← Về phòng
        </button>
        <div role="group" aria-label="Chọn quyển">
          <button
            type="button"
            disabled={entries.length < 2}
            onClick={() => controls.current?.step(-1)}
            aria-keyshortcuts="ArrowLeft ["
            aria-label="Quyển trước"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => controls.current?.read()}
            aria-keyshortcuts="F"
            className="wheel-read"
            aria-label={"Đọc " + current.title}
          >
            <kbd>F</kbd> Đọc <b>{number(index + 1)}</b> /{" "}
            {number(entries.length)}
          </button>
          <button
            type="button"
            disabled={entries.length < 2}
            onClick={() => controls.current?.step(1)}
            aria-keyshortcuts="ArrowRight ] Q"
            aria-label="Quyển sau"
          >
            ›
          </button>
        </div>
      </div>
      <span className="sr-only" role="status">
        {index + 1} / {entries.length} · {current.title}
      </span>
    </section>
  );
}
