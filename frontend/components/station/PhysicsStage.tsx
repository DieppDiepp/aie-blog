import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { layout, point, type Flight, type Layout } from "./physics";
import type { createLabScene } from "./lab-scene";

export const metric = (n: number) => n.toFixed(2).replace(".", ",");

function Plot({
  f,
  other,
  fit,
  time,
}: {
  f: Flight;
  other?: Flight;
  fit: Layout;
  time: number;
}) {
  const X = (x: number) => 310 + 40 * x,
    Y = (y: number) => 268 - 40 * y;
  const ball = point(f, fit, time);
  function arc(q: Flight) {
    const end = point(q, fit, q.duration);
    const apex = point(q, fit, q.duration / 2);
    return (
      "M" +
      X(fit.left) +
      " 268 Q" +
      X(apex.x) +
      " " +
      Y(apex.y * 2) +
      " " +
      X(end.x) +
      " 268"
    );
  }
  return (
    <svg className="lab-plot" viewBox="0 0 620 356" aria-hidden="true">
      <defs>
        <pattern
          id="lab-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
          y="8"
        >
          <path d="M20 0H0V20" fill="none" stroke="#b6d8e234" />
        </pattern>
      </defs>
      <rect x="30" y="28" width="560" height="240" fill="url(#lab-grid)" />
      <path
        d={"M" + X(fit.left) + " 36V268H590"}
        stroke="#a5c2cd"
        strokeWidth="1.6"
        fill="none"
      />
      <g fill="#cad8dd" fontSize="17">
        <text x={X(fit.left) - 9} y="48" textAnchor="end">
          y (m)
        </text>
        <text x="540" y="296">
          x (m)
        </text>
      </g>
      {other && (
        <path
          d={arc(other)}
          fill="none"
          stroke="#54e1cc"
          strokeWidth="3"
          strokeDasharray="7 5"
        />
      )}
      <path d={arc(f)} fill="none" stroke="#ffb341" strokeWidth="3" />
      <path
        d={"M" + X(ball.x) + " " + Y(ball.y) + "V268"}
        stroke="#ffce71"
        strokeDasharray="5 5"
      />
      <circle
        r="7"
        fill="#ff6133"
        stroke="#fff1b9"
        strokeWidth="2"
        cx={X(ball.x)}
        cy={Y(ball.y)}
      />
      <g fill="#ffce83" fontSize="18" textAnchor="middle">
        <text x={X(fit.left)} y="294">
          0
        </text>
        <text
          x={X(fit.left + (f.distance * fit.scale) / 2)}
          y={Y(f.height * fit.scale) - 14}
        >
          {metric(f.height)} m
        </text>
        <text x={X(fit.left + f.distance * fit.scale)} y="320">
          {metric(f.distance)} m
        </text>
      </g>
    </svg>
  );
}

export function PhysicsStage({
  f,
  other,
  time,
}: {
  f: Flight;
  other?: Flight;
  time: number;
}) {
  const fit = useMemo(() => layout(f, other), [f, other]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createLabScene> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">(
    "loading",
  );
  const [flat, setFlat] = useState(false);
  const [yaw, rotate] = useState(-0.115);
  const drag = useRef<{ x: number; yaw: number; id: number } | null>(null);
  const [size, resize] = useState(0);
  const model = status === "ready" && !flat;
  useEffect(() => {
    let live = true;
    const el = canvas.current!;
    function fallback() {
      scene.current?.dispose();
      scene.current = null;
      setStatus("fallback");
    }
    el.addEventListener("webglcontextlost", fallback);
    const ro = new ResizeObserver(() => resize(el.clientWidth));
    ro.observe(el);
    import("./lab-scene")
      .then(({ createLabScene }) => {
        if (!live) return;
        scene.current = createLabScene(el);
        setStatus("ready");
      })
      .catch(() => {
        if (live) fallback();
      });
    return () => {
      live = false;
      ro.disconnect();
      el.removeEventListener("webglcontextlost", fallback);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (!model || !scene.current) return;
    try {
      scene.current.draw(f, other, fit, time, yaw);
    } catch {
      scene.current.dispose();
      scene.current = null;
      setStatus("fallback");
    }
  }, [f, other, fit, time, yaw, model, size]);
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, yaw };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const current = drag.current;
    if (!current || e.pointerId !== current.id) return;
    rotate(
      Math.min(
        0.48,
        Math.max(
          -0.48,
          current.yaw -
            ((e.clientX - current.x) / e.currentTarget.clientWidth) * 2,
        ),
      ),
    );
  }
  return (
    <div
      className="lab-stage"
      data-mode={model ? "3d" : "2d"}
      data-angle={yaw.toFixed(3)}
    >
      <div className="lab-display">
        <canvas
          ref={canvas}
          aria-label="Quỹ đạo quả bóng trên bàn thí nghiệm"
          onPointerDown={start}
          onPointerMove={move}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        {!model && <Plot f={f} fit={fit} other={other} time={time} />}
      </div>
      {model && (
        <div className="lab-equations">
          <div>x(t) ≈ {metric(f.vx)}t</div>
          <div>y(t) ≈ {metric(f.vy)}t − 4,905t²</div>
        </div>
      )}
      <div className="lab-mode">
        <span>
          {model
            ? "Kéo để xoay bàn"
            : status === "fallback"
              ? "Đồ thị 2D · Không có WebGL"
              : status === "loading"
                ? "Đang dựng bàn 3D…"
                : "Đồ thị 2D"}
        </span>
        {model && (
          <button
            onClick={() => rotate(-0.115)}
            aria-label="Đặt lại góc nhìn"
            title="Đặt lại góc nhìn"
          >
            ↺
          </button>
        )}
        {status === "ready" && (
          <button onClick={() => setFlat(!flat)}>
            {model ? "Xem đồ thị" : "Xem bàn 3D"}
          </button>
        )}
      </div>
    </div>
  );
}
