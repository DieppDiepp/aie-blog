"use client";
import Link from "next/link";
import type { SkyPort } from "../station/instrument-frame";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { GraphData } from "@/lib/graph";
import { StationSound } from "../station/sound";
import {
  closestTurn,
  moon,
  planet,
  project,
  wrap,
} from "../station/astronomy/orbits";
import type { createOrrery } from "./orrery";
import { drawSky } from "./starfield";
import "./observatory.css";

const pad = (index: number) => String(index).padStart(2, "0");
type Dial = { select: (index: number) => void };
function slug(id: string) {
  return id.slice(id.indexOf(":") + 1);
}

type Host = {
  port: SkyPort | null;
  failed: boolean;
  sound: StationSound;
  muted: boolean;
  toggleSound: () => void;
  close: () => void;
};
export function SkyDialog({ data, host }: { data: GraphData; host: Host }) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = modal.current!;
    el.showModal();
    el.querySelector<HTMLButtonElement>(".obs-close")?.focus({
      preventScroll: true,
    });
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={modal}
      className="obs-window"
      aria-label="Bản đồ tri thức"
      onCancel={(e) => {
        e.preventDefault();
        host.close();
      }}
    >
      <KnowledgeGraph data={data} host={host} />
    </dialog>
  );
}
export function KnowledgeGraph({
  data,
  host,
}: {
  data: GraphData;
  host?: Host;
}) {
  const port = host?.port;
  const close = host?.close;
  const embedded = !!host;
  const Container = embedded ? "div" : "main";
  const prefix = embedded ? "#sky/" : "#";
  const router = useRouter();
  const { topics, links } = useMemo(() => {
    const topics = data.nodes.filter((n) => n.kind === "topic");
    const lookup = new Map(data.nodes.map((n) => [n.id, n]));
    const links = topics.map((topic) =>
      data.edges
        .filter((e) => e.target === topic.id)
        .map((e) => lookup.get(e.source)!),
    );
    return { topics, links };
  }, [data]);
  const count = topics.length;
  const [index, setIndex] = useState(0);
  const [highlight, setHighlight] = useState(-1);
  const [sound] = useState(() => host?.sound ?? new StationSound());
  const [localMuted, setMuted] = useState(false);
  const muted = host?.muted ?? localMuted;
  const [mode, setMode] = useState<"flat" | "3d">("flat");
  const dial = useRef<Dial | null>(null);
  const stars = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const listing = useRef<HTMLDivElement>(null);
  const current = topics[index];
  const articles = links[index];
  function toggle() {
    if (host) return host.toggleSound();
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
  }
  useEffect(() => {
    if (stars.current) drawSky(stars.current);
    const el = plate.current!,
      surface = canvas.current;
    const markers = Array.from(labels.current!.children) as HTMLButtonElement[];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let live = true,
      drawId = 0,
      position = 0,
      target = 0,
      choice = 0,
      previous = 0;
    let renderer:
      | (Pick<ReturnType<typeof createOrrery>, "draw"> & {
          dispose?: () => void;
        })
      | undefined;
    let drag: {
      id: number;
      x: number;
      y: number;
      start: number;
      width: number;
      active: boolean;
    } | null = null;
    let suppressClick = false;
    try {
      sound.muted = localStorage.getItem("aie.muted") === "true";
    } catch {}
    setMuted(sound.muted);
    function fallback() {
      renderer?.dispose?.();
      renderer = undefined;
      setMode("flat");
    }
    function paint() {
      markers.forEach((marker, i) => {
        const { x, z, size } = planet(i, position, count);
        const point = project(x, z);
        marker.style.left = point.left;
        marker.style.top = point.top;
        marker.style.setProperty("--d", String((size * 200) / 15) + "%");
        marker.dataset.rear = String(z < 0);
        marker.style.zIndex = String(10 + Math.round(z));
      });
      if (renderer) {
        try {
          renderer.draw(position);
        } catch {
          fallback();
        }
      }
    }
    function frame(now: number) {
      drawId = 0;
      const dt = previous ? Math.min(50, now - previous) : 16;
      previous = now;
      if (!drag) {
        const delta = target - position;
        position =
          reduced.matches || Math.abs(delta) < 0.002
            ? target
            : position + delta * (1 - Math.exp(-dt / 82));
      }
      paint();
      if (!drag && position !== target) wake();
      else previous = 0;
    }
    function wake() {
      if (!drawId && live && !document.hidden)
        drawId = requestAnimationFrame(frame);
    }
    function choose(next: number, announce = true) {
      drag = null;
      delete el.dataset.dragging;
      choice = wrap(next, count);
      target = closestTurn(position, choice, count);
      setIndex(choice);
      setHighlight(-1);
      if (announce) {
        sound.unlock();
        sound.play("pick");
        history.replaceState(
          history.state,
          "",
          prefix + slug(topics[choice].id),
        );
      }
      listing.current?.scrollTo(0, 0);
      wake();
    }
    dial.current = { select: choose };
    function readHash() {
      if (embedded && !location.hash.startsWith(prefix)) return;
      const i = topics.findIndex(
        (t) => slug(t.id) === location.hash.slice(prefix.length),
      );
      position = i < 0 ? 0 : i;
      choose(position, false);
      paint();
    }
    function press(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        choose(choice + (e.key === "ArrowLeft" ? -1 : 1));
      } else if (!e.repeat && e.key === "Escape") {
        e.preventDefault();
        if (close) close();
        else router.push("/#sky");
      } else if (!e.repeat && e.code === "KeyN") toggle();
    }
    function start(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0 || drag) return;
      suppressClick = false;
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        start: position,
        width: el.clientWidth,
        active: false,
      };
    }
    function move(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) return;
        el.setPointerCapture(e.pointerId);
        drag.active = true;
        suppressClick = true;
        el.dataset.dragging = "true";
      }
      position = drag.start - (dx / drag.width) * 4;
      wake();
    }
    function end(e: PointerEvent) {
      if (drag?.id !== e.pointerId) return;
      const moved = drag.active;
      drag = null;
      delete el.dataset.dragging;
      if (moved && e.type === "pointerup") choose(Math.round(position));
      else wake();
    }
    function click(e: MouseEvent) {
      if (suppressClick && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
      suppressClick = false;
    }
    function pause() {
      drag = null;
      delete el.dataset.dragging;
      sound.silence();
      wake();
    }
    const observer = new ResizeObserver(wake);
    observer.observe(el);
    document.addEventListener("keydown", press);
    window.addEventListener("hashchange", readHash);
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", pause);
    el.addEventListener("pointerdown", start);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    el.addEventListener("click", click, true);
    surface?.addEventListener("webglcontextlost", fallback);
    if (embedded) {
      renderer = port ?? undefined;
      setMode(port ? "3d" : "flat");
    }
    readHash();
    if (surface)
      import("./orrery")
        .then(({ createOrrery }) => {
          if (!live) return;
          renderer = createOrrery(surface, count);
          renderer.draw(position);
          setMode("3d");
        })
        .catch(() => {
          if (live) fallback();
        });
    return () => {
      live = false;
      cancelAnimationFrame(drawId);
      dial.current = null;
      observer.disconnect();
      document.removeEventListener("keydown", press);
      window.removeEventListener("hashchange", readHash);
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", pause);
      el.removeEventListener("pointerdown", start);
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      el.removeEventListener("click", click, true);
      surface?.removeEventListener("webglcontextlost", fallback);
      renderer?.dispose?.();
      if (!embedded) sound.dispose();
    };
  }, [count, router, sound, topics, close, port, embedded, prefix]);
  return (
    <Container
      className="observatory"
      data-mode={mode}
      data-pending={(host && !host.port && !host.failed) || undefined}
    >
      {!embedded && (
        <div className="obs-stars" aria-hidden="true">
          <canvas ref={stars} width={1600} height={1000} />
        </div>
      )}
      <header className="obs-top">
        {host ? (
          <button className="obs-close" onClick={host.close}>
            ← Đài quan sát
          </button>
        ) : (
          <Link href="/#sky" prefetch={false}>
            ← <span>Đài quan sát</span>
          </Link>
        )}
        <span className="obs-mark">
          <i />
          AIE <span> / </span> 06
        </span>
        <div>
          <button
            title="Âm thanh (N)"
            onClick={toggle}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="19"
              height="19"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="none"
            >
              <path d="M3 9h4l5-4v14l-5-4H3z" />
              <path
                d={muted ? "M16 9l6 6m0-6-6 6" : "M15 8q4 4 0 8M18 5q7 7 0 14"}
              />
            </svg>
          </button>
          <Link href="/blog">Thư viện ↗</Link>
        </div>
      </header>
      <div className="obs-layout">
        <section className="obs-instrument" aria-label="Mô hình thiên văn">
          <h1>Bản đồ tri thức</h1>
          <div
            ref={plate}
            className={embedded ? "obs-plate sky-frame" : "obs-plate"}
          >
            <div className="obs-flat" aria-hidden="true">
              <i />
              <i />
              <i />
              <b />
            </div>
            {!embedded && <canvas ref={canvas} aria-hidden="true" />}
            <div className="obs-labels" ref={labels}>
              {topics.map((topic, i) => {
                const { x, z, size } = planet(i, 0, count);
                return (
                  <button
                    key={topic.id}
                    data-id={slug(topic.id)}
                    data-rear={z < 0}
                    aria-pressed={index === i}
                    aria-label={topic.label}
                    onClick={() => dial.current?.select(i)}
                    style={
                      {
                        ...project(x, z),
                        "--d": (size * 200) / 15 + "%",
                      } as React.CSSProperties
                    }
                  >
                    <i />
                    <span>{topic.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="obs-moons" aria-label="Các bài trên quỹ đạo">
              {articles.slice(0, 8).map((article, i) => (
                <Link
                  key={article.id}
                  prefetch={false}
                  href={article.href}
                  aria-label={article.label}
                  data-hot={highlight === i}
                  style={moon(i, Math.min(8, articles.length))}
                  onFocus={() => setHighlight(i)}
                  onBlur={() => setHighlight(-1)}
                  onMouseEnter={() => setHighlight(i)}
                  onMouseLeave={() => setHighlight(-1)}
                >
                  {i + 1}
                </Link>
              ))}
            </div>
          </div>
          <div className="obs-controls">
            <button
              aria-label="Chủ đề trước"
              onClick={() => dial.current?.select(index - 1)}
            >
              ←
            </button>
            <span>
              {pad(index + 1)} <em>/ {pad(count)}</em>
            </span>
            <button
              aria-label="Chủ đề sau"
              onClick={() => dial.current?.select(index + 1)}
            >
              →
            </button>
            <small>Kéo để xoay</small>
          </div>
        </section>
        <section className="obs-catalog" aria-label="Thông tin chủ đề">
          <div className="obs-heading" aria-live="polite" aria-atomic="true">
            <div className="obs-kicker">
              Chủ đề {pad(index + 1)} <i /> {articles.length} bài viết
            </div>
            <h2>{current.label}</h2>
            <p>{current.blurb}</p>
          </div>
          <div ref={listing} className="obs-posts">
            {articles.map((a, i) => (
              <Link
                href={a.href}
                prefetch={false}
                key={a.id}
                data-hot={highlight === i}
                onMouseEnter={() => setHighlight(i)}
                onMouseLeave={() => setHighlight(-1)}
                onFocus={() => setHighlight(i)}
                onBlur={() => setHighlight(-1)}
              >
                <small>{pad(i + 1)}</small>
                <span>{a.label}</span>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
            {!articles.length && (
              <div className="obs-empty">
                <span aria-hidden="true">✧</span>Chưa có bài viết về chủ đề này.
                {links.some((list) => list.length > 0) && (
                  <button
                    onClick={() =>
                      dial.current?.select(
                        links.findIndex((list) => list.length > 0),
                      )
                    }
                  >
                    Tới chủ đề có bài →
                  </button>
                )}
              </div>
            )}
          </div>
          <Link className="obs-topic" href={current.href}>
            Xem trang chủ đề <span>↗</span>
          </Link>
        </section>
      </div>
      <noscript>
        <a href="/topics">Tất cả chủ đề</a>
      </noscript>
    </Container>
  );
}
