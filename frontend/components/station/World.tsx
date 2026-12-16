"use client";

import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { spawn, type Pose } from "./movement";

import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { disposeScene } from "./parts";
import { bindInput } from "./input";
import { archive } from "./core";
import { plaza } from "./plaza";
import { rooms, zones, type Room, type Entry } from "./zones";

type Props = {
  mode: "walk" | "machine";
  articles: Entry[];
  initial: number;
  onFailure: () => void;
  onVisit: (room: Room) => void;
};
export default function World({
  mode,
  articles,
  initial,
  onFailure,
  onVisit,
}: Props) {
  const [index, setIndex] = useState(initial);
  const [near, setNear] = useState<Room | null>(null);
  const joystick = useRef<HTMLDivElement>(null);
  const approach = useRef<(room: Room) => void>(() => {});
  const [destination, targetRoom] = useState<Room | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const reset = useRef(() => {});
  const pins = useRef<HTMLDivElement>(null);
  const selection = useRef(initial);
  const replay = useRef(() => {});
  const entry = articles[index];
  const walking = mode === "walk";
  function choose(i: number) {
    selection.current = (i + articles.length) % articles.length;
    setIndex(selection.current);
    replay.current();
  }
  useEffect(() => {
    const el = canvas.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        canvas: el,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      onFailure();
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(walking ? 53 : 39, 1, 0.1, 200);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const low = matchMedia("(pointer:coarse)").matches;
    const cap = low ? 1 : 1.5;
    let ratio = Math.min(devicePixelRatio, cap),
      last = 0,
      frame = 0,
      slow = 0;
    let offset = 0,
      dirty = true,
      current: Room | null = null;
    const labels = Array.from(
      pins.current?.children || [],
    ) as HTMLButtonElement[];
    const projector = new T.Vector3();
    const gen = new T.PMREMGenerator(renderer),
      env = new RoomEnvironment();
    const light = gen.fromScene(env, 0.04);
    scene.environment = light.texture;
    scene.environmentIntensity = walking ? 0.52 : 1.4;
    env.dispose();
    gen.dispose();
    scene.add(new T.HemisphereLight(0xfff7ef, 0x8597ac, walking ? 0.94 : 0.78));
    let pose: Pose = spawn;
    try {
      const saved = JSON.parse(sessionStorage.getItem("aie.pose") ?? "null");
      if (
        saved &&
        ["x", "z", "yaw", "heading"].every(
          (k) => Number.isFinite(saved[k]) && Math.abs(saved[k]) < 10000,
        )
      )
        pose = saved;
    } catch {}
    const city = walking ? plaza(scene, camera, pose) : null;
    function preserve() {
      if (city)
        try {
          sessionStorage.setItem("aie.pose", JSON.stringify(city.walker.pose));
        } catch {}
    }
    window.addEventListener("pagehide", preserve);
    let requested: Room | null = null;
    reset.current = () => {
      city?.reset();
      requested = null;
      targetRoom(null);
    };
    const radar = marker.current;
    approach.current = (id) => {
      if (!city) return;
      if (current === id) {
        onVisit(id);
        return;
      }
      requested = id;
      targetRoom(id);
      city.walker.approach(id);
    };
    const machine = walking ? null : archive(scene, camera);
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight;
      renderer.setPixelRatio(
        Math.min(ratio, Math.sqrt(2400000 / Math.max(1, w * h))),
      );
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      wake();
    }
    function draw(now: number) {
      frame = 0;
      if (document.hidden) return;
      if (paused) {
        city?.walker.stop();
        return;
      }
      const elapsed = now - last;
      if (elapsed < 30) slow = Math.max(0, slow - 1);
      if (elapsed < (low ? 31 : 15)) {
        frame = requestAnimationFrame(draw);
        return;
      }
      if (elapsed > 42 && elapsed < 300 && ++slow > 18 && ratio > 0.8) {
        ratio = Math.max(0.8, ratio - 0.25);
        slow = 0;
        resize();
      }
      last = now;
      dirty = false;
      if (city) {
        const zone = city.render(Math.min(elapsed / 1000, 0.06), now, reduce);
        if ((zone ?? null) !== current) {
          current = zone ?? null;
          setNear(current);
        }
        if (requested && (!city.walker.goal || current === requested)) {
          requested = null;
          targetRoom(null);
        }
        const { x, z, yaw } = city.walker.pose;
        if (radar)
          radar.style.transform =
            "translate(" + x * 2 + "px," + z * 2 + "px) rotate(" + yaw + "rad)";
        // Read dimensions once before writing transforms. Keep hotspots clear
        // of the header, radar and any closer interaction label.
        const width = el.clientWidth,
          height = el.clientHeight;
        const occupied: [number, number][] = [];
        zones.forEach(({ x, z, id }, i) => {
          projector.set(x, id === "core" ? 2.9 : 3.2, z).project(camera);
          const label = labels[i];
          if (!label) return;
          const left = Math.round((1 + projector.x) * width * 0.5);
          const top = Math.round((1 - projector.y) * height * 0.5);
          label.hidden =
            projector.z > 1 ||
            projector.z < 0 ||
            left < 68 ||
            left > width - 68 ||
            top < (width < 850 ? 104 : 116) ||
            top > height * 0.74 ||
            (left > width * 0.96 - 176 && top < 275) ||
            occupied.some(
              ([lx, ly]) =>
                Math.abs(left - lx) < 142 && Math.abs(top - ly) < 52,
            );
          if (label.hidden) return;
          occupied.push([left, top]);
          label.style.transform =
            "translate(-50%,-100%) translate(" + left + "px," + top + "px)";
        });
      }
      const playing = machine?.render(now, offset, reduce);
      renderer.render(scene, camera);
      if (!frame && (city || playing || dirty))
        frame = requestAnimationFrame(draw);
    }
    function wake() {
      dirty = true;
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    }
    const unbind = bindInput(el, joystick.current, city, camera, {
      onFailure,
      visit: () => {
        if (current) onVisit(current);
      },
      flip: (delta) => choose(selection.current + delta),
      rotate: (dx) => {
        offset = T.MathUtils.clamp(offset - dx * 0.006, -1, 1);
        wake();
      },
      cancel: () => {
        requested = null;
        targetRoom(null);
      },
    });
    let paused = false;
    const panels = new MutationObserver(() => {
      paused = !!el.closest("main")?.querySelector(".st-overlay");
      if (paused) city?.walker.stop();
      wake();
    });
    panels.observe(el.closest("main")!, { childList: true });
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    replay.current = () => {
      if (machine) {
        offset = 0;
        machine.select(articles[selection.current], selection.current);
      }
      wake();
    };
    resize();
    replay.current();
    document.addEventListener("visibilitychange", wake);
    return () => {
      preserve();
      window.removeEventListener("pagehide", preserve);
      panels.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", wake);
      unbind();
      disposeScene(scene);
      light.dispose();
      renderer.dispose();
    };
  }, [walking, articles, onVisit, onFailure]);
  return (
    <div className="st-world">
      <canvas
        ref={canvas}
        aria-label={
          walking
            ? "Điều khiển nhân vật trong quảng trường"
            : "Tay máy mở bài viết đã chọn"
        }
      />
      {walking && (
        <div ref={pins}>
          {zones.map((z) => (
            <button
              className="st-marker"
              key={z.id}
              onClick={() => approach.current(z.id)}
            >
              {rooms[z.id].name}
            </button>
          ))}
        </div>
      )}
      {walking && (
        <div className="st-radar">
          <div className="st-compass" aria-label="Vị trí trong trạm">
            {zones.map((z) => (
              <button
                key={z.id}
                aria-label={"Đi đến " + rooms[z.id].name}
                title={rooms[z.id].name}
                className={z.id === destination ? "chosen" : ""}
                style={{ left: 50 + z.x * 2, top: 50 + z.z * 2 }}
                onClick={() => approach.current(z.id)}
              />
            ))}
            <span ref={marker} />
          </div>
          <button className="st-reset" onClick={() => reset.current()}>
            Về điểm đầu
          </button>
        </div>
      )}
      {walking && (
        <div className="st-stick" ref={joystick} aria-hidden="true">
          <i />
        </div>
      )}
      <div className={"st-hud" + (walking ? " st-walking" : "")}>
        <div>
          <button
            className="st-back"
            onClick={() => onVisit(walking ? "home" : "core")}
          >
            ← {walking ? "Toàn cảnh" : "Danh sách bài"}
          </button>
          <div aria-live="polite">
            <h2>
              {walking
                ? near
                  ? rooms[near].name
                  : "Khám phá trạm"
                : entry?.title}
            </h2>
            <p>
              {walking
                ? "WASD / chạm để đi. Shift chạy. Kéo để xoay."
                : `0${index + 1} / ${articles.length}  •  ${entry?.minutes} phút đọc  •  Kéo để xoay`}
            </p>
          </div>
        </div>
        <div className="st-dock">
          {walking ? (
            <button
              className="st-main"
              onClick={() => approach.current(near ?? destination ?? "core")}
            >
              {near
                ? "E / " + rooms[near].name
                : destination
                  ? "Đang đi…"
                  : "Đến lõi tri thức"}{" "}
              →
            </button>
          ) : (
            <>
              <button
                className="st-control"
                aria-label="Bài trước"
                onClick={() => choose(index - 1)}
              >
                ←
              </button>
              <button
                className="st-control"
                aria-label="Bài sau"
                onClick={() => choose(index + 1)}
              >
                →
              </button>
              <button className="st-control" onClick={() => replay.current()}>
                Xem lại
              </button>
              {entry && (
                <a className="st-main" href={"/blog/" + entry.slug}>
                  Đọc bài →
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
