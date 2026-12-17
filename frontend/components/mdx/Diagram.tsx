"use client";

import { useRef, useState } from "react";
import "./diagram.css";

// Reserve the published SVG viewBox before requesting the lazy image.
// The existing diagrams share a 900 × 560 canvas except for the wider
// storage flow. An intrinsic ratio takes precedence for future uploads.
export function Diagram({ src, alt }: { src: string; alt: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [large, zoom] = useState(false);
  const [viewing, setViewing] = useState(false);
  const ratio = src.split("?")[0].endsWith("/serve-path.svg")
    ? "1000 / 560"
    : "900 / 560";
  const description = alt || "Sơ đồ minh họa";
  return (
    <figure className="mt-8 read-diagram">
      <button
        type="button"
        className="diagram-open"
        aria-label={
          (failed ? "Thử tải lại sơ đồ" : "Phóng to sơ đồ") +
          (alt ? " · " + alt : "")
        }
        aria-haspopup={failed ? undefined : "dialog"}
        onClick={() => {
          if (failed) {
            setFailed(false);
            return;
          }
          setViewing(true);
          dialog.current?.showModal();
        }}
      >
        {failed ? (
          <span className="diagram-offline" style={{ aspectRatio: ratio }}>
            <svg
              viewBox="0 0 70 36"
              width="70"
              height="36"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="none"
              aria-hidden="true"
            >
              <path d="M16 18h13M42 18h12M38 7l-7 22" />
              <rect x="2" y="11" width="14" height="14" rx="3" />
              <rect x="54" y="11" width="14" height="14" rx="3" />
            </svg>
            Chưa tải được sơ đồ <u>Thử lại</u>
          </span>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              loading="lazy"
              style={{ aspectRatio: "auto " + ratio }}
              onError={() => setFailed(true)}
            />
            <span className="diagram-zoom" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                stroke="currentColor"
                fill="none"
                strokeWidth="1.75"
              >
                <circle cx="10" cy="10" r="7" />
                <path d="M15 15l6 6M6 10h8m-4-4v8" />
              </svg>
            </span>
          </>
        )}
      </button>
      {alt && (
        <figcaption className="mt-2.5 border-l-2 border-accent pl-3 font-serif text-[14px] italic leading-relaxed text-muted">
          {alt}
        </figcaption>
      )}
      <dialog
        className="diagram-view"
        ref={dialog}
        aria-label="Xem sơ đồ"
        onClose={() => {
          zoom(false);
          setViewing(false);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <header>
          <button
            type="button"
            aria-pressed={large}
            onClick={() => zoom((v) => !v)}
          >
            {large ? "Vừa màn hình" : "Phóng to"}
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Đóng ×
          </button>
        </header>
        <div
          className="diagram-pan"
          data-large={large}
          tabIndex={0}
          role="region"
          aria-label={description}
        >
          {/* Reuse the decoded resource. Closed dialogs must not eager-load media. */}
          {viewing && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={alt}
              src={src}
              onError={() => {
                dialog.current?.close();
                setFailed(true);
              }}
            />
          )}
        </div>
      </dialog>
    </figure>
  );
}
