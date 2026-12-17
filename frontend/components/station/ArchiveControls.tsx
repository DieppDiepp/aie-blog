"use client";

import { articlePath } from "./catalog";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  duration,
  steps,
  extractionLabel,
  inspectionStops,
  inspectionTime,
  type Step,
  type Extraction,
} from "./extraction";
import type { Entry } from "./zones";
import "./archive.css";

export type ArchiveDisplay = {
  read: () => void;
  update: (stage: Step, clock: Readonly<Extraction>) => void;
};
type Props = {
  ref: Ref<ArchiveDisplay>;
  entry: Entry;
  flip: (delta: number) => void;
  toggle: () => void;
  seek: (ms: number) => void;
  open: () => boolean;
};

// The scene owns the clock. Update only the native range on animation
// frames, keeping React renders limited to stage and playback changes.
export default function ArchiveControls({
  ref,
  entry,
  flip,
  toggle,
  seek,
  open,
}: Props) {
  const reader = useRef<HTMLAnchorElement>(null);
  const scrubber = useRef<HTMLInputElement>(null);
  const [state, setState] = useState({
    label: steps.rack,
    action: "Tạm dừng",
  });
  useImperativeHandle(ref, () => {
    let lastLabel = "",
      lastAction = "",
      lastMs = -1;
    return {
      read: () => reader.current?.click(),
      update(stage, { time, playing }) {
        const action = playing
          ? "Tạm dừng"
          : time === duration
            ? "Xem lại"
            : "Tiếp tục";
        const slider = scrubber.current;
        const ms = Math.round(time / 10) * 10;
        if (slider && lastMs !== ms) {
          slider.value = String(ms);
          slider.style.setProperty("--elapsed", (ms / duration) * 100 + "%");
          lastMs = ms;
        }
        const label = extractionLabel(stage, ms);
        if (label !== lastLabel || action !== lastAction) {
          lastLabel = label;
          lastAction = action;
          setState({ label, action });
        }
      },
    };
  }, []);
  return (
    <>
      <label className="st-timeline">
        <span>{state.label}</span>
        <span className="st-stroke">
          <i aria-hidden="true">
            {inspectionStops.map((ms) => (
              <b key={ms} style={{ left: (100 * ms) / duration + "%" }} />
            ))}
          </i>
          <input
            type="range"
            aria-label="Tiến trình trích xuất"
            aria-valuetext={state.label}
            title="Page Up và Page Down để chuyển giữa các mốc cơ khí"
            aria-keyshortcuts="PageUp PageDown"
            onKeyDown={(e) => {
              if (
                e.altKey ||
                e.metaKey ||
                e.ctrlKey ||
                (e.key !== "PageUp" && e.key !== "PageDown")
              )
                return;
              e.preventDefault();
              seek(
                inspectionTime(
                  e.currentTarget.valueAsNumber,
                  e.key === "PageUp" ? 1 : -1,
                ),
              );
            }}
            ref={scrubber}
            min={0}
            max={duration}
            step={10}
            defaultValue={0}
            onChange={(e) => seek(e.currentTarget.valueAsNumber)}
          />
        </span>
      </label>
      <button
        className="st-control"
        aria-label="Bài trước"
        aria-keyshortcuts="ArrowLeft"
        onClick={() => flip(-1)}
      >
        ←
      </button>
      <button
        className="st-control"
        aria-label="Bài sau"
        aria-keyshortcuts="ArrowRight"
        onClick={() => flip(1)}
      >
        →
      </button>
      <button
        className="st-control st-transport"
        onClick={toggle}
        aria-keyshortcuts="Space"
        title="Dừng hoặc tiếp tục (Space) · Xem lại (R)"
      >
        {state.action}
      </button>
      <a
        ref={reader}
        className="st-main"
        href={articlePath(entry)}
        onClick={(e) => {
          if (
            !e.defaultPrevented &&
            !e.altKey &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.shiftKey &&
            e.button === 0 &&
            open()
          )
            e.preventDefault();
        }}
      >
        Đọc bài →
      </a>
    </>
  );
}
