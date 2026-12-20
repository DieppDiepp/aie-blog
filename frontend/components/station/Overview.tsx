"use client";

import { useReadingLog } from "./reading-log";
import { articlePath, latestArticle } from "./catalog";
import { useEffect, useRef, useState } from "react";
import { rooms, type Entry, type Room } from "./zones";
import type { Site } from "./atlas";
import { symbols } from "./landmarks";
import { CharacterPreview } from "./AvatarPicker";
import SkyTraffic from "./SkyTraffic";
import "./overview.css";

// Anchor every callout to the image plane, not to the viewport. The same
// coordinates work when the art is letterboxed on a phone or wide monitor.
const markers: readonly [Site, number, number][] = [
  ["desk", 21, 48],
  ["plaza", 44, 28],
  ["core", 50, 42],
  ["sky", 77, 24],
  ["lab", 81, 50],
];

type Props = {
  articles: Entry[];
  projectCount: number;
  failure: "context" | "lost" | "load" | null;
  open: (id: Room | "walk") => void;
  chart: boolean;
  showChart: (site: Site) => void;
};

export default function Overview({
  articles,
  projectCount,
  failure,
  open,
  chart,
  showChart,
}: Props) {
  const [hover, setHover] = useState<Site | null>(null);
  const markerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const { marks } = useReadingLog();
  // Only resolve live titles from the current feed. Locally stored IDs
  // never become links on their own, even if the author withdrew a story.
  const reading = marks.find(
    (m) => m.percent < 100 && articles.some((entry) => entry.slug === m.slug),
  );
  const latest =
    (reading && articles.find((entry) => entry.slug === reading.slug)) ??
    latestArticle(articles);
  const failed = failure !== null;
  const primary = failed ? "core" : "walk";
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        chart ||
        document.querySelector(".st-overlay,dialog[open]")
      )
        return;
      if (e.code === "KeyM" && !failed) {
        e.preventDefault();
        if (!e.repeat) showChart(hover ?? "core");
      } else if (e.code === "KeyF") {
        e.preventDefault();
        if (!e.repeat) open(hover ?? primary);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const current = markers.findIndex(([id]) => id === hover);
        const target =
          current === -1
            ? 2
            : (current + dir + markers.length) % markers.length;
        markerRefs.current[target]?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [open, chart, showChart, hover, primary, failed]);
  return (
    <>
      <div className="ov-sky">
        <div className="ov-scene">
          <picture>
            <source media="(max-width: 600px)" srcSet="/station/1-900.webp" />
            <img alt="" src="/station/1-1672.webp" fetchPriority="high" />
          </picture>
          <SkyTraffic />
          <nav aria-label="Các khu trên trạm" className="ov-pins">
            {markers.map(([id, x, y], i) => (
              <button
                key={id}
                className="st-pin"
                type="button"
                ref={(el) => {
                  markerRefs.current[i] = el;
                }}
                data-site={id}
                data-active={hover === id}
                aria-label={rooms[id].name}
                aria-keyshortcuts={hover === id ? "F" : undefined}
                style={{ left: x + "%", top: y + "%" }}
                onClick={() => open(id)}
                onFocus={() => setHover(id)}
                onBlur={() => setHover(null)}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setHover(id);
                }}
                onPointerLeave={() =>
                  setHover(
                    markers.find(
                      (_, j) =>
                        markerRefs.current[j] === document.activeElement,
                    )?.[0] ?? null,
                  )
                }
              >
                <span className="ov-sign">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d={symbols[id]} />
                  </svg>
                  {rooms[id].name}
                  <kbd aria-hidden="true">F</kbd>
                </span>
                <i aria-hidden="true" />
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="st-bottom ov-bottom">
        <div className="ov-intro">
          {!failed && (
            <div className="ov-avatar">
              <CharacterPreview />
            </div>
          )}
          <h1>
            Trạm <em>tri thức</em>
          </h1>
          {failed && (
            <p role="status">
              {failure === "lost"
                ? "Trình duyệt đã ngắt phiên đồ họa 3D."
                : failure === "context"
                  ? "Trình duyệt chưa mở được WebGL 2. Hãy kiểm tra cài đặt tăng tốc đồ họa."
                  : "Không tải được cảnh 3D."}{" "}
              <button
                type="button"
                className="ov-retry"
                onClick={() => open("walk")}
              >
                Thử lại 3D
              </button>
            </p>
          )}
          <div className="st-actions">
            <button
              className="st-main"
              aria-keyshortcuts={hover ? undefined : "F"}
              onClick={() => open(primary)}
            >
              <kbd aria-hidden="true">F</kbd>
              {failed ? "Chọn bài viết" : "Khám phá 3D"}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M5 19 19 5 M6 5h13v13" />
              </svg>
            </button>
            {failed ? (
              <a href="/blog">Đến thư viện →</a>
            ) : (
              <button onClick={() => open("core")}>
                Chọn bài viết <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
        {latest && (
          <aside className="ov-reading">
            <a
              href={articlePath(latest) + (reading ? "#aie-read" : "")}
              className="ov-latest"
            >
              <small>
                {reading ? "Đọc tiếp" : "Bài mới nhất"}{" "}
                {reading ? (
                  <>
                    <i />
                    {reading.percent}%
                  </>
                ) : latest.author ? (
                  <>
                    <i />
                    <span>@{latest.author}</span>
                  </>
                ) : latest.minutes ? (
                  <>
                    <i />
                    {latest.minutes} phút đọc
                  </>
                ) : null}
              </small>
              <strong>{latest.title}</strong>
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            </a>
            <div>
              <a href="/blog">{articles.length} bài kỹ thuật</a>
              <i />
              <a href="/projects">{projectCount} dự án</a>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
