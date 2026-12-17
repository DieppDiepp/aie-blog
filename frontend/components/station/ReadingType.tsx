"use client";

import {
  anchorOffset,
  captureAnchor,
  readingBlocks,
  readingLine,
} from "./reading-data";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./reading-type.css";

const key = "aie:reading-type:v1";
const defaults = {
  theme: "paper",
  font: "serif",
  spacing: "normal",
  size: 100,
};
const choices = {
  theme: { paper: "Giấy", white: "Trắng", night: "Đêm" },
  font: { serif: "Có chân", sans: "Không chân" },
  spacing: { normal: "Chuẩn", wide: "Rộng" },
};
const sizes = [90, 100, 110, 120, 130];

function load() {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    if (
      value &&
      sizes.includes(value.size) &&
      Object.entries(choices).every(
        ([field, options]) =>
          typeof value[field] === "string" &&
          Object.hasOwn(options, value[field]),
      )
    ) {
      const { theme, font, spacing, size } = value;
      return { theme, font, spacing, size };
    }
  } catch {
    // Storage can be unavailable or contain invalid JSON.
  }
  return defaults;
}

export default function ReadingType() {
  const keepLine = useRef<(() => void) | null>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const [prefs, setPrefs] = useState(defaults);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => setPrefs(load()), []);

  useLayoutEffect(() => {
    keepLine.current?.();
  }, [prefs]);
  function open() {
    keepLine.current = null;
    // Pin the visible paragraph across reflow instead of keeping the
    // pixel offset from the old line wrapping and font metrics.
    const prose = document.querySelector<HTMLElement>(
      ".reading-page .read-prose",
    );
    if (prose) {
      const line = readingLine();
      const box = prose.getBoundingClientRect();
      if (box.top <= line && box.bottom > line) {
        const blocks = readingBlocks(prose);
        const anchor = captureAnchor(blocks, line);
        if (anchor)
          keepLine.current = () => {
            if (!prose.isConnected) return;
            const delta =
              anchorOffset(blocks, anchor.block, anchor.fraction) -
              readingLine();
            if (Math.abs(delta) > 0.5)
              window.scrollBy({ top: delta, behavior: "instant" });
          };
      }
    }
    panel.current?.showModal();
    keepLine.current?.();
  }
  function apply(next: typeof defaults) {
    if (next === prefs) return;
    setPrefs(next);
    try {
      if (next === defaults) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  function group(field: keyof typeof choices, label: string) {
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="type-options">
          {Object.entries(choices[field]).map(([value, title]) => (
            <button
              key={value}
              type="button"
              data-choice={value}
              aria-pressed={prefs[field] === value}
              onClick={() => apply({ ...prefs, [field]: value })}
            >
              {title}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <>
      <button
        type="button"
        className="reading-type"
        data-theme={prefs.theme}
        data-font={prefs.font}
        data-size={prefs.size}
        data-spacing={prefs.spacing}
        aria-label="Tùy chỉnh đọc"
        title="Tùy chỉnh đọc"
        aria-haspopup="dialog"
        onClick={open}
      >
        Aa
      </button>
      <dialog
        ref={panel}
        onClose={() => {
          keepLine.current?.();
          keepLine.current = null;
        }}
        className="type-panel"
        aria-labelledby="type-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="type-sheet">
          <div className="type-row">
            <h2 id="type-title">Tùy chỉnh đọc</h2>
            <button
              type="button"
              aria-label="Đóng tùy chỉnh đọc"
              onClick={() => panel.current?.close()}
            >
              ×
            </button>
          </div>
          <p className="type-sample">Trạm tri thức</p>
          {group("theme", "Màu nền")}
          <div className="type-row" role="group" aria-label="Cỡ chữ">
            <span>Cỡ chữ</span>
            <button
              type="button"
              aria-label="Giảm cỡ chữ"
              disabled={prefs.size === sizes[0]}
              onClick={() => apply({ ...prefs, size: prefs.size - 10 })}
            >
              −
            </button>
            <output aria-label="Cỡ chữ">{prefs.size}%</output>
            <button
              type="button"
              aria-label="Tăng cỡ chữ"
              disabled={prefs.size === sizes.at(-1)}
              onClick={() => apply({ ...prefs, size: prefs.size + 10 })}
            >
              +
            </button>
          </div>
          {group("font", "Kiểu chữ")}
          {group("spacing", "Giãn dòng")}
          {temporary && <p role="status">Không thể lưu trên thiết bị này.</p>}
          <div className="type-row">
            <button type="button" onClick={() => apply(defaults)}>
              Đặt lại
            </button>
            <button type="button" onClick={() => panel.current?.close()}>
              Xong
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
