"use client";

import { useEffect, useRef, useState } from "react";
import {
  captureAnchor,
  anchorOffset,
  locateBlock,
  readingBlocks,
  readingLine,
  readingPercent,
  type ReadingMark,
} from "./reading-data";
import {
  snapshot,
  rememberReading,
  forgetReading,
  readingKey,
} from "./reading-log";
import "./reading-place.css";

export default function ReadingPlace({ slug }: { slug: string }) {
  const [saved, show] = useState<ReadingMark>();
  const discard = useRef<() => void>(() => {});
  const jump = useRef<() => void>(() => {});
  useEffect(() => {
    const prose = document.querySelector<HTMLElement>(
      ".reading-page .read-prose",
    );
    if (!prose) return;
    const blocks = readingBlocks(prose);
    if (!blocks.length) return;
    const { mark } = snapshot(slug);
    show(mark);
    let timer = 0,
      frame = 0,
      pending: ReadingMark | undefined,
      disposed = false;
    let expected = mark?.at;
    let restoring = false;
    let release: () => void = () => {};
    function flush() {
      window.clearTimeout(timer);
      if (!pending) return;
      const record = pending;
      pending = undefined;
      if (rememberReading(record, expected)) expected = record.at;
    }
    function hide() {
      if (document.hidden) flush();
    }
    function measure() {
      frame = 0;
      if (disposed || restoring || !prose?.isConnected) return;
      const line = readingLine();
      const { top, bottom } = prose.getBoundingClientRect();
      if ((top > line && bottom > innerHeight) || scrollY <= 0) return;
      const percent = readingPercent(top, bottom, innerHeight, line);
      if (!percent) return;
      const anchor = captureAnchor(blocks, line);
      if (!anchor) return;
      pending = { slug, at: Date.now(), percent, ...anchor };
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 480);
    }
    function schedule() {
      if (!frame && !restoring) frame = requestAnimationFrame(measure);
    }
    function resume() {
      const { mark: place } = snapshot(slug);
      if (!prose || !place || place.percent === 100) return;
      release();
      pending = undefined;
      const block = locateBlock(blocks, place);
      restoring = true;
      // Re-anchor while fonts and diagrams settle. Yield immediately when
      // the reader scrolls or follows another link.
      function align() {
        if (!prose?.isConnected || !restoring) return;
        const line = readingLine();
        const rect = prose.getBoundingClientRect();
        const target =
          block >= 0
            ? anchorOffset(blocks, block, place!.fraction)
            : rect.top +
              (Math.max(0, rect.height - innerHeight + line) * place!.percent) /
                100;
        const y = scrollY + target - line;
        window.scrollTo({ top: y, behavior: "instant" });
      }
      const observer = new ResizeObserver(align);
      observer.observe(prose);
      const id = requestAnimationFrame(align);
      const settle = window.setTimeout(() => release(), 2500);
      const events = [
        "pointerdown",
        "touchstart",
        "wheel",
        "keydown",
        "hashchange",
      ] as const;
      release = () => {
        restoring = false;
        observer.disconnect();
        cancelAnimationFrame(id);
        window.clearTimeout(settle);
        for (const event of events)
          window.removeEventListener(event, release, true);
      };
      for (const event of events)
        window.addEventListener(event, release, {
          capture: true,
          passive: true,
        });
      align();
    }
    jump.current = resume;
    discard.current = () => {
      if (!forgetReading(slug)) return;
      release();
      pending = undefined;
      expected = undefined;
      show(undefined);
    };
    // Normal visits and shared section links always keep their own target.
    if (location.hash === "#aie-read" && mark && mark.percent < 100) {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
      resume();
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    function sync(e: StorageEvent) {
      if (e.key !== null && e.key !== readingKey) return;
      const latest = snapshot(slug);
      if (latest.mark?.at !== expected || !latest.enabled) pending = undefined;
      expected = latest.mark?.at;
      show(latest.mark);
    }
    window.addEventListener("storage", sync);
    return () => {
      disposed = true;
      release();
      cancelAnimationFrame(frame);
      flush();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [slug]);
  if (!saved) return null;
  const done = saved.percent === 100;
  return (
    <div className="read-place">
      {done ? (
        <span>✓ Đã đọc</span>
      ) : (
        <button type="button" onClick={() => jump.current()}>
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" opacity=".28" />
            <circle
              cx="12"
              cy="12"
              r="10"
              pathLength="100"
              strokeDasharray={saved.percent + " 100"}
              transform="rotate(-90 12 12)"
            />
            <path d="m10 7 6 5-6 5z" fill="currentColor" stroke="none" />
          </svg>
          Đọc tiếp · {saved.percent}%
        </button>
      )}
      <button
        type="button"
        className="read-forget"
        title="Xóa tiến độ đọc"
        aria-label="Xóa tiến độ đọc"
        onClick={() => {
          discard.current();
        }}
      >
        ×
      </button>
    </div>
  );
}
