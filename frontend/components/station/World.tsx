"use client";

import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { spawn, type Pose } from "./movement";

import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { disposeScene } from "./parts";
import type { StationSound } from "./sound";
import type { Look } from "./look";
import { bindInput } from "./input";
import { archive } from "./core";
import { plaza } from "./plaza";
import { rooms, zones, type Room, type Entry } from "./zones";

const actions = {
  core: ["Chọn bài viết", "Mở kho 3D", "#machine"],
  desk: ["Vào phòng tác giả", "Viết bài", "/studio"],
  lab: ["Vào phòng thí nghiệm", "Xem dự án", "/projects"],
  sky: ["Vào đài quan sát", "Bản đồ tri thức", "/graph"],
  plaza: ["Vào quảng trường", "Mở thư viện", "/blog"],
} as const;

type Props = {
  sound: StationSound;
  mode: "walk" | "machine";
  articles: Entry[];
  initial: number;
  onFailure: () => void;
  onVisit: (room: Room | "machine") => void;
};
export default function World({
  sound,
  mode,
  articles,
  initial,
  onFailure,
  onVisit,
}: Props) {
  const [index, setIndex] = useState(initial);
  const [near, setNear] = useState<Room | null>(null);
  const [look, setLook] = useState<Look>("free");
  const [choice, setChoice] = useState(0);
  const selectedAction = useRef(0);
  const dash = useRef(() => {});
  const dashKey = useRef<HTMLButtonElement>(null);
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
  function interact(room: Room, option: number) {
    sound.play("confirm");
    if (option === 0 || room === "home") return onVisit(room);
    if (room === "core") return onVisit("machine");
    window.location.assign(actions[room][2]);
  }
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
        antialias: !walking || !matchMedia("(pointer:coarse)").matches,
        powerPreference: walking ? "high-performance" : "low-power",
      });
    } catch {
      onFailure();
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(walking ? 53 : 39, 1, 0.1, 200);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const low = matchMedia("(pointer:coarse)").matches;
    const cap = low ? 1 : walking ? 1.25 : 1.5;
    let width = 1,
      height = 1,
      restingDash = true;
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
    const previousView = new T.Matrix4();
    let labelsDirty = true,
      lastFov = 0;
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
    dash.current = () => {
      if (city?.walker.dash()) {
        sound.play("dash");
        requested = null;
        targetRoom(null);
      }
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
    const machine = walking ? null : archive(scene, camera, sound);
    let lastStep = 0;
    function resize() {
      labelsDirty = true;
      const w = (width = el.clientWidth),
        h = (height = el.clientHeight);
      renderer.setPixelRatio(
        Math.min(
          ratio,
          Math.sqrt((walking ? 2000000 : 2400000) / Math.max(1, w * h)),
        ),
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
      // Follow the display cadence. A millisecond cutoff would skip every
      // second or third frame on 90/144 Hz screens.
      const elapsed = last ? now - last : 0;
      if (city && elapsed > 0 && elapsed < 180) {
        slow = Math.max(0, slow + (elapsed > 23 ? 1 : -1));
        if (slow > 22 && ratio > 0.7) {
          ratio = Math.max(0.7, ratio - 0.18);
          slow = 0;
          resize();
        }
      }
      last = now;
      dirty = false;
      if (city) {
        const zone = city.render(Math.min(elapsed / 1000, 0.1), now, reduce);
        const foot = Math.floor(city.walker.stride / Math.PI);
        if (
          foot !== lastStep &&
          !city.walker.dashing &&
          city.walker.speed > 0.8
        )
          sound.play("step");
        lastStep = foot;
        const ready = city.walker.cooldown <= 0;
        if (ready !== restingDash && dashKey.current) {
          restingDash = ready;
          dashKey.current.disabled = !ready;
        }
        if ((zone ?? null) !== current) {
          current = zone ?? null;
          labelsDirty = true;
          selectedAction.current = 0;
          setChoice(0);
          if (current) sound.play("near");
          setNear(current);
        }
        if (requested && (!city.walker.goal || current === requested)) {
          requested = null;
          targetRoom(null);
        }
        if (
          labelsDirty ||
          !previousView.equals(camera.matrixWorld) ||
          lastFov !== camera.fov
        ) {
          lastFov = camera.fov;
          labelsDirty = false;
          previousView.copy(camera.matrixWorld);
          updateLabels(city.walker.pose);
        }
      }
      const playing = machine?.render(now, offset, reduce);
      renderer.render(scene, camera);
      if (!frame && (city || playing || dirty))
        frame = requestAnimationFrame(draw);
    }
    function updateLabels({ x, z, yaw }: Pose) {
      if (radar)
        radar.style.transform =
          "translate(" + x * 2 + "px," + z * 2 + "px) rotate(" + -yaw + "rad)";
      // Read dimensions once before writing transforms. Keep hotspots clear
      // of the header, radar and any closer interaction label.

      const occupied: [number, number][] = [];
      zones.forEach(({ x, z, id }, i) => {
        projector.set(x, id === "core" ? 2.9 : 3.2, z).project(camera);
        const label = labels[i];
        if (!label) return;
        const left = Math.round((1 + projector.x) * width * 0.5);
        const top = Math.round((1 - projector.y) * height * 0.5);
        const hide =
          id === current ||
          projector.z > 1 ||
          projector.z < 0 ||
          left < 68 ||
          left > width - 68 ||
          top < (width < 850 ? 104 : 116) ||
          top > height * 0.74 ||
          (left > width * 0.96 - 176 && top < 275) ||
          occupied.some(
            ([lx, ly]) => Math.abs(left - lx) < 142 && Math.abs(top - ly) < 52,
          );
        if (label.hidden !== hide) label.hidden = hide;
        if (hide) return;
        occupied.push([left, top]);
        label.style.transform =
          "translate(-50%,-100%) translate(" + left + "px," + top + "px)";
      });
    }
    function wake() {
      dirty = true;
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    }
    const input = bindInput(el, joystick.current, city, camera, {
      onFailure,
      visit: () => {
        if (current) interact(current, selectedAction.current);
      },
      look: setLook,
      dash: () => dash.current(),
      cycle: () => {
        if (!current) return;
        sound.play("pick");
        selectedAction.current = 1 - selectedAction.current;
        setChoice(selectedAction.current);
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
      if (paused) {
        input.pause();
        sound.silence();
      }
      last = 0;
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
    function visibility() {
      if (document.hidden) input.pause();
      last = 0;
      wake();
    }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      preserve();
      window.removeEventListener("pagehide", preserve);
      panels.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      input.dispose();
      if (machine) sound.silence();
      disposeScene(scene);
      light.dispose();
      renderer.dispose();
    };
  }, [walking, articles, onVisit, onFailure, sound]);
  return (
    <div className="st-world" data-look={look}>
      <canvas
        ref={canvas}
        tabIndex={-1}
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
      {walking && near && near !== "home" && (
        <section
          key={near}
          className="st-interact"
          aria-label={rooms[near].name}
          aria-live="polite"
        >
          <div>
            <strong>{rooms[near].name}</strong>
            <small>Q / Cuộn để chọn</small>
          </div>
          {[0, 1].map((option) => (
            <button
              key={option}
              aria-pressed={option === choice}
              onClick={() => interact(near, option)}
            >
              <kbd>{choice === option ? "E" : ""}</kbd>
              {actions[near][option]}
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </section>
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
            <h2>{walking ? "Khám phá trạm" : entry?.title}</h2>
            <p>
              {walking ? (
                <>
                  <span className="st-key-hint">
                    {look === "free"
                      ? "WASD để chạy · C để xoay theo chuột"
                      : look === "locked"
                        ? "Di chuột để xoay · Giữ Alt để trỏ"
                        : "Xoay trong cửa sổ · Giữ Alt để trỏ"}{" "}
                    · Shift tăng tốc
                  </span>
                  <span className="st-touch-hint">
                    Kéo để xoay · Chạm để đi
                  </span>
                </>
              ) : (
                `0${index + 1} / ${articles.length}  •  ${entry?.minutes} phút đọc  •  Kéo để xoay`
              )}
            </p>
          </div>
        </div>
        <div className="st-dock">
          {walking ? (
            <>
              {!near && look === "free" && (
                <button
                  className="st-control st-autowalk"
                  onClick={() => approach.current(destination ?? "core")}
                >
                  {destination ? "Đang đi…" : "Đến lõi"}
                </button>
              )}
              <button
                className="st-main st-dash"
                ref={dashKey}
                onClick={() => dash.current()}
              >
                <span className="st-key-hint">Chuột trái · </span>Lướt{" "}
                <span aria-hidden="true">»</span>
              </button>
            </>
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
