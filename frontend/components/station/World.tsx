"use client";

import { useEffect, useRef, useState } from "react";
import * as T from "three";
import dynamic from "next/dynamic";
import { landing, type Site, type Landmark } from "./atlas";
import type { Journey } from "./Atlas";
import { spawn, type Pose } from "./movement";

import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { disposeScene } from "./parts";
import type { StationSound } from "./sound";
import type { Look } from "./look";
import { bindInput } from "./input";
import { Cadence } from "./cadence";
import ArchiveControls, { type ArchiveDisplay } from "./ArchiveControls";
import { archive } from "./core";
import { plaza } from "./plaza";
import { rooms, zones, type Room, type Entry } from "./zones";

const Atlas = dynamic(() => import("./Atlas"), {
  ssr: false,
  loading: () => <div className="st-atlas-pending">Đang mở bản đồ…</div>,
});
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
  onSelect: (index: number) => void;
  onVisit: (room: Room | "machine") => void;
};
export default function World({
  sound,
  mode,
  articles,
  initial,
  onSelect,
  onFailure,
  onVisit,
}: Props) {
  const [map, setMap] = useState<{ pose: Pose; start: Site } | null>(null);
  const showMap = useRef(() => {});
  const closeMap = useRef<(mode?: Journey, site?: Landmark) => void>(() => {});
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
  const distanceReadout = useRef<HTMLSpanElement>(null);
  const radarPath = useRef<SVGPolylineElement>(null);
  const stopRoute = useRef(() => {});
  const reset = useRef(() => {});
  const pins = useRef<HTMLDivElement>(null);
  const selection = useRef(initial);
  const replay = useRef<(userReplay?: boolean) => void>(() => {});
  const seek = useRef<(ms: number) => void>(() => {});
  const toggle = useRef(() => {});
  const display = useRef<ArchiveDisplay>(null);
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
    onSelect(selection.current);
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
    if (!walking) {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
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
    stopRoute.current = () => {
      city?.walker.cancelRoute();
      requested = null;
      targetRoom(null);
      wake();
    };
    reset.current = () => {
      city?.reset();
      stopRoute.current();
    };
    dash.current = () => {
      if (city?.walker.dash()) {
        sound.play("dash");
        requested = null;
        targetRoom(null);
      }
    };
    const radar = marker.current;
    const radarPanel = radar?.closest<HTMLElement>(".st-radar");
    let radarLeft = Infinity,
      radarBottom = 0;
    function measureRadar() {
      if (!radarPanel) return;
      radarLeft = radarPanel.offsetLeft;
      radarBottom = radarPanel.offsetTop + radarPanel.offsetHeight;
      labelsDirty = true;
      wake();
    }
    approach.current = (id) => {
      if (!city) return;
      if (current === id) {
        onVisit(id);
        return;
      }
      requested = id;
      targetRoom(id);
      city.walker.approach(id);
      city.followRoute();
    };
    const machine = walking ? null : archive(scene, camera, sound, articles);
    let lastStep = 0;
    function resize() {
      labelsDirty = true;
      measureRadar();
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
    let atlasOpen = false,
      restoreMouse = false;
    const cadence = new Cadence();
    let lastDistance = -1,
      guiding = false;
    function draw(now: number) {
      frame = 0;
      if (document.hidden || atlasOpen) return;
      if (paused) {
        city?.walker.stop();
        return;
      }
      // Follow the display cadence. A millisecond cutoff would skip every
      // second or third frame on 90/144 Hz screens.
      const elapsed = last ? now - last : 0;
      last = now;
      const dt = city
        ? cadence.tick(now, elapsed, dirty || city.moving(), reduce)
        : 0;
      if (dt < 0) {
        frame = requestAnimationFrame(draw);
        return;
      }
      if ((city || machine?.cycle.playing) && elapsed > 0 && elapsed < 180) {
        slow = Math.max(0, slow + (elapsed > 23 ? 1 : -1));
        if (slow > 22 && ratio > 0.7) {
          ratio = Math.max(0.7, ratio - 0.18);
          slow = 0;
          resize();
        }
      }
      dirty = false;
      if (city) {
        const zone = city.render(dt, now, reduce);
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
        if (guiding !== !!city.walker.goal) {
          guiding = !!city.walker.goal;
          labelsDirty = true;
        }
        if (requested && !city.walker.goal) {
          requested = null;
          targetRoom(null);
        }
        if (requested && distanceReadout.current) {
          const meters = Math.ceil(city.walker.remaining);
          if (meters !== lastDistance || !distanceReadout.current.textContent) {
            lastDistance = meters;
            distanceReadout.current.textContent = meters + " m";
          }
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
      if (machine) {
        const stage = machine.render(now, offset);
        display.current?.update(stage, machine.cycle);
      }
      renderer.render(scene, camera);
      if (!frame && (city || machine?.cycle.playing || dirty))
        frame = requestAnimationFrame(draw);
    }
    function updateLabels({ x, z, yaw }: Pose) {
      if (radar)
        radar.style.transform =
          "translate(" + x * 2 + "px," + z * 2 + "px) rotate(" + -yaw + "rad)";
      const points = city?.walker.waypoints;
      if (radarPath.current) {
        if (points?.length) {
          let path = 50 + x * 2 + "," + (50 + z * 2);
          for (const pt of points)
            path += " " + (50 + pt.x * 2) + "," + (50 + pt.z * 2);
          radarPath.current.setAttribute("points", path);
        } else if (radarPath.current.hasAttribute("points"))
          radarPath.current.removeAttribute("points");
      }
      // Keep labels clear of the header, radar and route controls.
      const occupied: [number, number][] = [];
      zones.forEach(({ x, z, id }, i) => {
        projector.set(x, id === "core" ? 2.9 : 3.2, z).project(camera);
        const label = labels[i];
        if (!label) return;
        const left = Math.round((1 + projector.x) * width * 0.5);
        const anchor = Math.round((1 - projector.y) * height * 0.5);
        // The radar changes height when a touch interaction opens. Cache
        // its bounds on resize so moving the camera never forces layout.
        const underRadar = left > radarLeft - 78;
        const top = underRadar ? Math.max(anchor, radarBottom + 42) : anchor;
        const hide =
          id === current ||
          projector.z > 1 ||
          projector.z < 0 ||
          left < 68 ||
          left > width - 68 ||
          top < (width < 850 ? 104 : 116) ||
          top > height * 0.74 ||
          (underRadar && anchor < radarBottom - 38) ||
          (requested &&
            left < width * 0.04 + 300 &&
            top < (height <= 500 ? 150 : 204)) ||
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
      atlas: () => showMap.current(),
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
      playback: (restart) =>
        restart ? replay.current(true) : toggle.current(),
      rotate: (dx) => {
        offset = T.MathUtils.clamp(offset - dx * 0.006, -1, 1);
        wake();
      },
      cancel: () => stopRoute.current(),
    });
    showMap.current = () => {
      if (!city || atlasOpen || paused) return;
      atlasOpen = true;
      restoreMouse = input.suspend();
      sound.play("confirm");
      const start =
        zones.find((z) => z.id === (requested ?? current))?.id ?? "core";
      setMap({ pose: { ...city.walker.pose }, start });
    };
    closeMap.current = (mode, zone) => {
      if (!city || !atlasOpen) return;
      if (zone && mode) {
        const end = landing(zone);
        city.walker.stop();
        if (mode === "jump") {
          city.arrive(end);
          city.walker.active = zone.id;
          requested = null;
          preserve();
        } else {
          city.walker.walkTo(end);
          city.followRoute();
          requested = zone.id;
        }
        targetRoom(requested);
        sound.play("confirm");
      }
      setMap(null);
      atlasOpen = false;
      last = 0;
      labelsDirty = true;
      if (restoreMouse) input.restore();
      wake();
    };
    let paused = false;
    const panels = new MutationObserver(() => {
      paused = !!el.closest("main")?.querySelector(".st-overlay");
      machine?.cycle.suspend();
      if (paused) {
        input.pause();
        sound.silence();
      }
      last = 0;
      wake();
    });
    panels.observe(el.closest("main")!, { childList: true });
    const observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === el)) resize();
      else measureRadar();
    });
    if (radarPanel) observer.observe(radarPanel);
    observer.observe(el);
    seek.current = (value) => {
      sound.silence();
      machine?.cycle.seek(value);
      wake();
    };
    toggle.current = () => {
      if (machine?.cycle.playing) sound.silence();
      machine?.cycle.toggle();
      wake();
    };
    replay.current = (userReplay = false) => {
      if (machine) {
        machine.select(selection.current, reduce && !userReplay);
      }
      wake();
    };
    resize();
    replay.current();
    function visibility() {
      machine?.cycle.suspend();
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
  }, [walking, articles, onVisit, onSelect, onFailure, sound]);
  return (
    <div className="st-world" data-look={look}>
      {map && (
        <Atlas
          {...map}
          close={closeMap.current}
          tick={() => sound.play("pick")}
        />
      )}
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
          <button
            className="st-atlas-key"
            aria-label="Mở bản đồ"
            title="Bản đồ (M)"
            onClick={() => showMap.current()}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15" />
            </svg>
            Bản đồ <kbd>M</kbd>
          </button>
          <button
            className="st-compass"
            title="Bản đồ (M)"
            aria-label="Vị trí trong trạm, mở bản đồ"
            onClick={() => showMap.current()}
          >
            <svg
              viewBox="0 0 100 100"
              width="100"
              height="100"
              aria-hidden="true"
            >
              <circle
                cx="50"
                cy="50"
                r="48"
                fill="#356779"
                stroke="#fff2c1"
                strokeWidth="2"
              />
              <circle
                cx="50"
                cy="50"
                r="43"
                fill="#ddd5b2"
                stroke="#78a46a"
                strokeWidth="5"
              />
              <circle
                cx="50"
                cy="50"
                r="22"
                fill="none"
                stroke="#9db9ac"
                strokeWidth="14"
              />
              {zones.map((z) => (
                <line
                  key={z.id}
                  x1="50"
                  y1="50"
                  x2={50 + 2 * z.x}
                  y2={50 + 2 * z.z}
                  stroke="#fbefd4"
                  strokeWidth="4"
                />
              ))}
              {zones.map((z) => (
                <circle
                  key={z.id}
                  cx={50 + z.x * 2}
                  cy={50 + z.z * 2}
                  r={z.radius * 1.66}
                  fill={z.id === destination ? "#ffc65c" : "#245465"}
                  stroke="#fffbe3"
                  strokeWidth="1.4"
                />
              ))}
              <polyline
                ref={radarPath}
                fill="none"
                stroke="#dd5217"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M50 43l6 7-6 7-6-7z" fill="#ffbc4c" />
              <path d="M50 1l4 9-4-2-4 2z" fill="white" />
            </svg>
            <span ref={marker} />
          </button>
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
      {walking && destination && (
        <button
          className="st-guidance"
          onClick={() => stopRoute.current()}
          aria-label="Dừng dẫn đường"
          aria-keyshortcuts="X"
        >
          <span>{rooms[destination].name}</span>
          <span ref={distanceReadout} />
          <kbd>X</kbd>
        </button>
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
              <kbd>{choice === option ? "F" : ""}</kbd>
              {actions[near][option]}
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </section>
      )}
      <div className={"st-hud" + (walking ? " st-walking" : " st-extraction")}>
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
                <>
                  <b>
                    {String(index + 1).padStart(2, "0")} /{" "}
                    {String(articles.length).padStart(2, "0")}
                  </b>{" "}
                  · {entry?.minutes} phút đọc · Kéo để xoay
                </>
              )}
            </p>
          </div>
        </div>
        <div className="st-dock">
          {walking ? (
            <>
              {!destination && !near && look === "free" && (
                <button
                  className="st-control st-autowalk"
                  onClick={() => approach.current("core")}
                >
                  Đến lõi
                </button>
              )}
              <button
                className="st-main st-dash"
                ref={dashKey}
                onClick={() => dash.current()}
              >
                <span className="st-key-hint">Chuột phải · </span>Lướt{" "}
                <span aria-hidden="true">»</span>
              </button>
            </>
          ) : (
            <ArchiveControls
              ref={display}
              entry={entry}
              flip={(delta) => choose(selection.current + delta)}
              toggle={() => toggle.current()}
              seek={(value) => seek.current(value)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
