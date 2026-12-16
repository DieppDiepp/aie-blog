"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { rooms, destinations, type Room, type Entry } from "./zones";
import { StationSound } from "./sound";
import "./station.css";

const World = dynamic(() => import("./World"), {
  ssr: false,
  loading: () => <div className="st-loading">Đang dựng trạm…</div>,
});
type View = Room | "walk" | "machine";
function isView(key: string): key is View {
  return Object.hasOwn(rooms, key) || key === "walk" || key === "machine";
}

function Art({ id }: { id: number }) {
  return (
    <picture key={id} className="st-art">
      <source media="(max-width: 600px)" srcSet={`/station/${id}-900.webp`} />
      <img alt="" fetchPriority="high" src={`/station/${id}-1672.webp`} />
    </picture>
  );
}

function Experiment() {
  const [angle, setAngle] = useState(38),
    [speed, setSpeed] = useState(25);
  const theta = (angle * Math.PI) / 180;
  const height = (speed ** 2 * Math.sin(theta) ** 2) / 19.62;
  const distance = (speed ** 2 * Math.sin(2 * theta)) / 9.81;
  const path = `M10 193 Q${10 + distance * 1.5} ${193 - height * 6} ${10 + distance * 3} 193`;
  return (
    <div className="st-experiment">
      <h2>Physics QA</h2>
      <p>Ném xiên trên mặt phẳng, bỏ qua sức cản không khí.</p>
      <svg viewBox="0 0 400 206" role="img" aria-label="Quỹ đạo ném xiên">
        <defs>
          <pattern id="sq" width="15" height="15" patternUnits="userSpaceOnUse">
            <path d="M0 15V0H15" fill="none" stroke="#ffffff29" />
          </pattern>
        </defs>
        <rect width="400" height="193" fill="url(#sq)" />
        <path d="M0 193H400" stroke="#fff8" />
        <path d={path} stroke="#ff9c42" strokeWidth="2" fill="none" />
        <circle r="6" fill="white" cx={10 + distance * 3} cy="193" />
        <circle key={path} r="5" fill="#ff8035">
          <animateMotion dur="1.5s" path={path} fill="freeze" />
        </circle>
      </svg>
      <output>
        Tầm xa {distance.toFixed(1)} m / Cao {height.toFixed(1)} m
      </output>
      <label>
        Góc ném {angle}°
        <input
          type="range"
          min="10"
          max="80"
          value={angle}
          onChange={(e) => setAngle(+e.target.value)}
        />
      </label>
      <label>
        Vận tốc {speed} m/s
        <input
          type="range"
          min="10"
          max="35"
          value={speed}
          onChange={(e) => setSpeed(+e.target.value)}
        />
      </label>
      <Link href="/projects">Xem các dự án ↗</Link>
    </div>
  );
}

export default function Station({
  articles,
  projectCount,
}: {
  articles: Entry[];
  projectCount: number;
}) {
  const [sound] = useState(() => new StationSound());
  const [muted, setMuted] = useState(false);
  const toggleSound = useCallback(() => {
    sound.muted = !sound.muted;
    setMuted(sound.muted);
    try {
      localStorage.setItem("aie.muted", String(sound.muted));
    } catch {}
    if (sound.muted) sound.silence();
    else {
      sound.unlock();
      sound.play("confirm");
    }
  }, [sound]);
  useEffect(() => {
    try {
      sound.muted = localStorage.getItem("aie.muted") === "true";
    } catch {}
    setMuted(sound.muted);
    function activate(e: Event) {
      if (document.querySelector(".st-overlay")) return;
      if (
        e instanceof KeyboardEvent &&
        e.code === "KeyN" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat &&
        document.querySelector(".st-world")
      ) {
        toggleSound();
        return;
      }
      if (
        location.hash === "#walk" ||
        location.hash === "#machine" ||
        (e.target instanceof Element &&
          e.target.closest(".st-actions,.st-articles"))
      )
        sound.unlock();
    }
    function quiet() {
      sound.silence();
    }
    window.addEventListener("pointerdown", activate, true);
    window.addEventListener("keydown", activate, true);
    window.addEventListener("click", activate, true);
    window.addEventListener("blur", quiet);
    document.addEventListener("visibilitychange", quiet);
    return () => {
      window.removeEventListener("pointerdown", activate, true);
      window.removeEventListener("keydown", activate, true);
      window.removeEventListener("click", activate, true);
      window.removeEventListener("blur", quiet);
      document.removeEventListener("visibilitychange", quiet);
      sound.dispose();
    };
  }, [sound, toggleSound]);
  const [view, setView] = useState<View>("home");
  const [menu, setMenu] = useState(false);
  const [returning, fromWalk] = useState(false);
  const [lab, setLab] = useState(false);
  const [selected, setSelected] = useState(0);
  const [failed, setFailed] = useState(false);
  const [label, setLabel] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const world = view === "walk" || (view === "machine" && articles.length > 0);
  const mapped = view === "home" || (view === "walk" && failed);
  const room =
    rooms[
      mapped
        ? "home"
        : view === "walk"
          ? "plaza"
          : view === "machine"
            ? "core"
            : view
    ];
  const open = useCallback((next: View) => {
    if (next === "home") fromWalk(false);
    setView(next);
    setMenu(false);
    setLab(false);
    setLabel("");
    setFailed(false);
    if (location.hash !== "#" + next) location.hash = next;
  }, []);
  useEffect(() => {
    const sync = () => {
      const key = location.hash.slice(1);
      setView(isView(key) ? key : "home");
      setLab(false);
      setMenu(false);
      setFailed(false);
      setLabel("");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (menu) search.current?.focus();
    function key(e: KeyboardEvent) {
      if (
        (e.key !== "Escape" && e.code !== "KeyF") ||
        e.defaultPrevented ||
        e.repeat ||
        document.querySelector(".st-atlas") ||
        e.composedPath().some((item) => item instanceof HTMLDialogElement)
      )
        return;
      if (e.code === "KeyF") {
        // Walking has its own proximity action. In a room, use the same
        // primary link/button that pointer and touch users see.
        if (
          menu ||
          lab ||
          view === "walk" ||
          view === "home" ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          e.isComposing
        )
          return;
        const primary = document.querySelector<HTMLElement>(
          ".st-actions .st-main, .st-dock a.st-main",
        );
        if (primary) {
          e.preventDefault();
          primary.click();
        }
        return;
      }
      if (menu) setMenu(false);
      else if (lab) setLab(false);
      else
        open(
          view === "machine"
            ? "core"
            : returning && view !== "walk"
              ? "walk"
              : "home",
        );
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [menu, lab, open, view, returning]);

  const visit = useCallback(
    (next: Room | "machine") => {
      fromWalk(location.hash === "#walk" && next !== "home");
      open(next);
    },
    [open],
  );
  const unavailable = useCallback(() => {
    setFailed(true);
  }, []);
  const core =
    view === "core" || (view === "machine" && (failed || !articles.length));
  const pins: [Room, number, number][] = [
    ["desk", 22, 47],
    ["plaza", 47, 25],
    ["sky", 78, 22],
    ["core", 51, 45],
    ["lab", 84, 53],
  ];
  return (
    <main
      className="station"
      data-room-action={!mapped && view !== "walk"}
      aria-label="AIE Knowledge Station"
    >
      <Art id={room.art} />
      <div className="st-shade" />
      <header className="st-top">
        <a
          className="st-logo"
          href="#home"
          onClick={() => open("home")}
          aria-label="AI Engineer Blog"
        >
          <i />
          AI ENGINEER BLOG
        </a>
        <nav>
          <Link href="/blog">Bài viết</Link>
          <Link href="/projects">Dự án</Link>
          <Link href="/authors/nguyen">Tác giả</Link>
          <Link href="/studio">Viết bài</Link>
        </nav>
        <div className="st-tools">
          {world && !failed && (
            <button
              className="st-sound"
              type="button"
              onClick={toggleSound}
              aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              title={muted ? "Bật âm thanh (N)" : "Tắt âm thanh (N)"}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" />
                {muted ? (
                  <path d="m16 10 5 5m0-5-5 5" />
                ) : (
                  <path d="M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14" />
                )}
              </svg>
            </button>
          )}
          <button
            className="st-menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? "Đóng" : "Danh mục"} <span>{menu ? "×" : "☰"}</span>
          </button>
        </div>
      </header>
      {world && !failed && (
        <World
          key={view}
          mode={view}
          sound={sound}
          articles={articles}
          initial={selected}
          onVisit={visit}
          onFailure={unavailable}
        />
      )}
      {(!world || failed) && (
        <>
          {mapped && (
            <div className="st-map">
              {pins.map(([id, x, y]) => (
                <button
                  key={id}
                  className="st-pin"
                  onClick={() => open(id)}
                  style={{ left: x + "%", top: y + "%" }}
                >
                  <b>{rooms[id].name}</b>
                  <i />
                </button>
              ))}
            </div>
          )}
          <div className="st-bottom">
            {failed && (
              <p role="status">
                Không tải được 3D. Bạn vẫn có thể mở từng khu và đọc bài trực
                tiếp.
              </p>
            )}
            {!mapped && (
              <button
                className="st-back"
                onClick={() => open(returning ? "walk" : "home")}
              >
                ← {returning ? "Tiếp tục đi bộ" : "Toàn cảnh"}
              </button>
            )}
            <div className="st-title">
              <div>
                {mapped && (
                  <div className="st-index">
                    <i /> AIE &nbsp; / &nbsp; KNOWLEDGE STATION
                  </div>
                )}
                <h1>{room.name}</h1>
                <div className="st-actions">
                  {(mapped || view === "plaza") && (
                    <>
                      <button className="st-main" onClick={() => open("walk")}>
                        Khám phá 3D <span>↗</span>
                      </button>
                      <button onClick={() => open("core")}>
                        Chọn bài viết →
                      </button>
                    </>
                  )}
                  {core && !failed && articles.length > 0 && (
                    <button className="st-main" onClick={() => open("machine")}>
                      Mở kho 3D ↗
                    </button>
                  )}
                  {core && <Link href="/blog">Đến thư viện →</Link>}
                  {view === "desk" && (
                    <>
                      <Link className="st-main" href="/authors/nguyen">
                        Gặp Nguyên ↗
                      </Link>
                      <Link href="/studio">Viết bài →</Link>
                    </>
                  )}
                  {view === "sky" && (
                    <>
                      <Link className="st-main" href="/graph">
                        Mở bản đồ tri thức ↗
                      </Link>
                      <Link href="/topics">Chủ đề →</Link>
                    </>
                  )}
                  {view === "lab" && (
                    <>
                      <button className="st-main" onClick={() => setLab(true)}>
                        Thử Physics QA ↗
                      </button>
                      <Link href="/projects">Các dự án →</Link>
                    </>
                  )}
                </div>
              </div>
              {core && (
                <div className="st-articles">
                  {articles.map((a, i) => (
                    <a
                      key={a.slug}
                      href={"/blog/" + a.slug}
                      onClick={(e) => {
                        if (
                          !failed &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          !matchMedia("(prefers-reduced-motion: reduce)")
                            .matches
                        ) {
                          e.preventDefault();
                          setSelected(i);
                          open("machine");
                        }
                      }}
                    >
                      <span>{String(i + 1).padStart(2, "0")}</span>
                      {a.title}
                    </a>
                  ))}
                </div>
              )}
              {mapped && (
                <div className="st-count">
                  <b>{String(articles.length).padStart(2, "0")}</b> bài kỹ thuật
                  &nbsp; / &nbsp; {String(projectCount).padStart(2, "0")} dự án
                </div>
              )}
            </div>
            <nav className="st-strip" aria-label="Chuyển khu vực">
              {destinations.map((id, i) => (
                <button
                  key={id}
                  aria-pressed={id === view}
                  onClick={() => open(id)}
                >
                  <span>0{i + 1}</span>
                  {rooms[id].name}
                </button>
              ))}
            </nav>
          </div>
        </>
      )}
      {(menu || lab) && (
        <div
          className="st-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMenu(false);
              setLab(false);
            }
          }}
        >
          <section
            className="st-drawer"
            aria-label={menu ? "Danh mục" : "Thí nghiệm"}
          >
            <button
              className="st-close"
              aria-label="Đóng"
              onClick={() => {
                setLab(false);
                setMenu(false);
              }}
            >
              ×
            </button>
            {menu ? (
              <>
                <h2>Thư viện</h2>
                <input
                  type="search"
                  placeholder="Tìm trong kho bài viết"
                  ref={search}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  aria-label="Tìm bài viết"
                />
                <div className="st-articles">
                  {articles
                    .filter((a) =>
                      a.title
                        .toLowerCase()
                        .includes(label.trim().toLowerCase()),
                    )
                    .map((a, i) => (
                      <Link key={a.slug} href={"/blog/" + a.slug}>
                        <span>{i + 1}</span>
                        {a.title}
                      </Link>
                    ))}
                  <p>Không tìm thấy bài viết.</p>
                </div>
                <div className="st-links">
                  <Link href="/blog">Tất cả bài viết</Link>
                  <Link href="/projects">Dự án</Link>
                  <Link href="/authors/nguyen">Tác giả</Link>
                  <Link href="/studio">Đăng nhập / Viết bài</Link>
                  <button onClick={() => open("home")}>Toàn cảnh trạm</button>
                  {destinations.map((id) => (
                    <button key={id} onClick={() => open(id)}>
                      {rooms[id].name}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <Experiment />
            )}
          </section>
        </div>
      )}
    </main>
  );
}
