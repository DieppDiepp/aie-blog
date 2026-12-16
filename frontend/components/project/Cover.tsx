"use client";
import { useState } from "react";

// Keep CDN traffic off the critical path. Mount a cover only when requested.
export default function Cover({ src, title }: { src: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <details
      className="bench-cover"
      onToggle={(event) => {
        if (event.currentTarget.open) {
          setLoaded(true);
          setFailed(false);
        }
      }}
    >
      <summary>
        Ảnh dự án
        <span aria-hidden="true" />
      </summary>
      {failed ? (
        <p role="status">Chưa tải được ảnh. Đóng rồi mở lại để thử lại.</p>
      ) : (
        <a href={src} target="_blank" rel="noreferrer">
          {loaded && (
            <img
              src={src}
              alt={"Ảnh dự án " + title}
              onError={() => setFailed(true)}
            />
          )}
          Mở ảnh gốc ↗
        </a>
      )}
    </details>
  );
}
