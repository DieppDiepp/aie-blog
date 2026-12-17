import { useEffect, useRef, useState } from "react";
import type { Exhibit } from "./cutaway";
import "./example-flow.css";

// Coordinates are in the model's local viewport, even inside the
// full-screen WebGL canvas. At the midpoint of a quadratic curve the
// tangent is parallel to the chord. Keep the arrow readable when paused.
export function positionSignal(
  svg: SVGSVGElement,
  a: number,
  b: number,
  x: number,
  y: number,
) {
  const dx = x - a,
    dy = y - b;
  const cx = (x + a) * 500 - dy * 255,
    cy = (y + b) * 500 + dx * 255;
  const curve = `M${a * 1000} ${b * 1000}Q${cx} ${cy} ${x * 1000} ${y * 1000}`;
  for (const line of svg.children[0].children) line.setAttribute("d", curve);
  const mx = (a + x) * 250 + cx * 0.5,
    my = (b + y) * 250 + cy * 0.5;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const scale = Math.min(1, Math.hypot(dx, dy) * 10);
  svg.children[1].setAttribute(
    "transform",
    `translate(${mx} ${my}) rotate(${angle}) scale(${scale})`,
  );
}

// Keep reading time separate from the 3D renderer. There is no animation
// loop between moves. An explicit pause preserves the remaining time.
const stepTime = (body: string) => 3800 + body.length * 26;
export function useExample(exhibit: Exhibit) {
  const { steps } = exhibit;
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const remaining = useRef<number | null>(null);
  const until = useRef(0);
  const last = steps.length - 1;
  const active = step >= 0;
  const note = steps[step];
  const done = step === last;
  function jump(to: number, run = false) {
    remaining.current = null;
    setPlaying(run && to >= 0 && to < last);
    setStep(to);
  }
  function start() {
    jump(0, !matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function toggle() {
    if (done) jump(0, true);
    else {
      if (playing)
        remaining.current = Math.max(0, until.current - performance.now());
      setPlaying(!playing);
    }
  }
  useEffect(() => {
    if (!playing || !note) return;
    const wait = remaining.current ?? stepTime(note.body);
    const deadline = performance.now() + wait;
    until.current = deadline;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    function pause() {
      remaining.current = Math.max(0, deadline - performance.now());
      setPlaying(false);
    }
    function visibility() {
      if (document.hidden) pause();
    }
    const timer = setTimeout(
      () => (document.hidden ? pause() : jump(step + 1, true)),
      wait,
    );
    document.addEventListener("visibilitychange", visibility);
    reduce.addEventListener("change", pause);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      reduce.removeEventListener("change", pause);
    };
  }, [step, playing, note]);
  const label = done ? "Xem lại" : playing ? "Tạm dừng" : "Tiếp tục";
  return {
    active,
    note,
    step,
    playing,
    start,
    jump,
    last,
    toggle,
    transport: (
      <div className="flow-steps" role="group" aria-label="Các bước mô phỏng">
        <button
          onClick={toggle}
          aria-label={label}
          title={label + " (Space)"}
          className="flow-play"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d={
                done
                  ? "M4 10a8 8 0 1 1 .6 6M4 4v6h6"
                  : playing
                    ? "M7 5h3v14H7zM14 5h3v14h-3z"
                    : "M6 4v16l13-8z"
              }
            />
          </svg>
        </button>
        {steps.map((part, i) => (
          <button
            key={i}
            aria-current={i === step ? "step" : undefined}
            title={part.title}
            aria-label={"Bước " + (i + 1) + " · " + part.title}
            data-past={i < step}
            onClick={() => jump(i)}
          >
            0{i + 1}
            {i === step && !done && (
              <i
                aria-hidden="true"
                style={{
                  animationDuration: stepTime(part.body) + "ms",
                  animationPlayState: playing ? "running" : "paused",
                }}
              />
            )}
          </button>
        ))}
      </div>
    ),
  };
}

const graphics = {
  browser: "M3 4h18v16H3zM3 9h18M6 6.5h1m2 0h1M7 13h9M7 16h6",
  router: "M3 5h18v6H3zM3 13h18v6H3zM6 8h1m3 0h1m-5 8h1m3 0h1M16 8h2m-2 8h2",
  database:
    "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  globe:
    "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3",
  photo:
    "M3 4h18v16H3zM3 17l6-7 5 5 2-2 5 5M17 9a1.5 1.5 0 1 0-3 0 1.5 1.5 0 1 0 3 0",
  box: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4l9 5",
  api: "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  edge: "M7 18a5 5 0 0 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8zM7 12h6l-2-2m6 5h-6l2 2",
};
const glyphs = {
  docker: [graphics.browser, graphics.api, graphics.database],
  storage: [graphics.photo, graphics.database, graphics.edge],
  pipeline: [graphics.box, graphics.database, graphics.router],
  tunnel: [graphics.browser, graphics.edge, graphics.router],
  dns: [graphics.browser, graphics.globe, graphics.lock],
};
export function WireDiagram({
  exhibit,
  index,
  choose,
}: {
  exhibit: Exhibit;
  index: number;
  choose: (i: number) => void;
}) {
  return (
    <div className="flow-schematic">
      <div
        className="flow-nodes"
        role="group"
        aria-label={"Sơ đồ " + exhibit.name}
      >
        {exhibit.parts.map((part, i) => (
          <button
            key={part.label}
            onClick={() => choose(i)}
            aria-pressed={index === i}
            aria-label={"Chọn " + part.title}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={glyphs[exhibit.topic][i]} />
            </svg>
            {part.label}
          </button>
        ))}
      </div>
      <div role="status">Sơ đồ 2D · Chọn bộ phận để xem</div>
    </div>
  );
}
