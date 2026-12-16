import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { OrbitGesture, wheelFactor } from "./lens";
import type { PhotoSession } from "./viewfinder";
import { lightName, type Period } from "./daylight";
import "./viewfinder.css";

const icons = {
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0",
  visible: "M2 12Q12-2 22 12 12 26 2 12Z M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  grid: "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  x: "M5 5l14 14M19 5 5 19",
  light:
    "M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
};
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.65"
      fill="none"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function PhotoControls({
  session,
  period,
  light,
}: {
  session: PhotoSession;
  period: Period;
  light: () => void;
}) {
  const { view, refresh, close, capture } = session;
  const dialog = useRef<HTMLDialogElement>(null);
  const [subject, showSubject] = useState(true);
  const [grid, showGrid] = useState(false);
  const [picture, review] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [scale, setScale] = useState(100);
  const [minimal, hide] = useState(false);
  const alive = useRef(false);
  const shutter = useRef<HTMLButtonElement>(null);
  const save = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    alive.current = true;
    el.showModal();
    shutter.current?.focus();
    return () => {
      alive.current = false;
      el.close();
    };
  }, []);
  useEffect(() => {
    if (!picture) return;
    save.current?.focus();
    return () => URL.revokeObjectURL(picture);
  }, [picture]);
  const [gesture] = useState(
    () => new OrbitGesture(rotate, zoom, () => hide((v) => !v)),
  );
  function rotate(dx: number, dy: number) {
    view.rotate(dx, dy);
    refresh();
  }
  function zoom(factor: number) {
    view.zoom(factor);
    setScale(Math.round(view.camera.zoom * 100));
    refresh();
  }
  function shoot() {
    if (pending || picture) return;
    setError(false);
    hide(false);
    setPending(true);
    gesture.cancel();
    capture((blob) => {
      if (!alive.current) return;
      setPending(false);
      if (!blob) {
        setError(true);
        return;
      }
      review(URL.createObjectURL(blob));
    });
  }
  function again() {
    review("");
    requestAnimationFrame(() => shutter.current?.focus());
  }
  // Hiding the toolbar can leave the active element on document.body.
  // Keep modal shortcuts available there as well as on the shutter.
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (
        ![
          "Escape",
          "KeyP",
          "KeyH",
          "KeyF",
          "KeyT",
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
        ].includes(e.code) &&
        !["+", "=", "-"].includes(e.key)
      )
        return;
      e.stopPropagation();
      e.preventDefault();
      if (e.code === "Escape" || e.code === "KeyP") {
        if (!e.repeat) {
          if (picture && e.code === "Escape") again();
          else close();
        }
        return;
      }
      if (picture || pending) return;
      if (e.code === "KeyT") {
        if (!e.repeat) light();
        return;
      }
      if (e.code === "KeyH") {
        if (!e.repeat) hide((v) => !v);
        return;
      }
      if (e.code === "KeyF") {
        if (!e.repeat) shoot();
        return;
      }
      const direction = (
        {
          ArrowLeft: [-15, 0],
          ArrowRight: [15, 0],
          ArrowUp: [0, -15],
          ArrowDown: [0, 15],
        } as Record<string, number[]>
      )[e.code];
      if (direction) {
        rotate(direction[0], direction[1]);
      }
      if (e.key === "+" || e.key === "=" || e.key === "-")
        zoom(e.key === "-" ? 1 / 1.13 : 1.13);
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  return (
    <dialog
      ref={dialog}
      className="st-photo"
      aria-label="Máy ảnh quảng trường"
      data-minimal={minimal && !picture}
      onCancel={(e) => {
        e.preventDefault();
        picture ? again() : close();
      }}
    >
      {picture ? (
        <div className="ph-review">
          <img src={picture} alt="Ảnh vừa chụp tại quảng trường" />
          <div>
            <button onClick={again}>← Chụp lại</button>
            <a ref={save} href={picture} download={"AIE-" + period + ".png"}>
              Lưu ảnh PNG ↓
            </a>
            <button onClick={close}>Trở về</button>
          </div>
        </div>
      ) : (
        <>
          <div
            className="ph-screen"
            aria-hidden="true"
            data-grid={grid}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.button !== 0 || pending) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              gesture.begin(e.pointerId, e.clientX, e.clientY);
            }}
            onPointerMove={(e) =>
              gesture.move(e.pointerId, e.clientX, e.clientY)
            }
            onPointerUp={(e) => gesture.end(e.pointerId, e.clientX, e.clientY)}
            onPointerCancel={(e) => gesture.cancel(e.pointerId)}
            onLostPointerCapture={(e) => gesture.cancel(e.pointerId)}
            onWheel={(e) => {
              e.stopPropagation();
              if (!pending && !e.ctrlKey && !e.metaKey)
                zoom(wheelFactor(e.deltaY, e.deltaMode));
            }}
          />
          <div className="ph-tools" inert={pending}>
            <button
              onClick={close}
              aria-label="Đóng máy ảnh"
              title="Trở về (P)"
            >
              <Icon name="x" />
            </button>
            <button
              className="ph-light"
              aria-label={"Đổi ánh sáng · " + lightName[period]}
              onClick={light}
              title="Đổi ánh sáng (T)"
            >
              <Icon name="light" />
              <span>{lightName[period]}</span>
            </button>
            <button
              aria-pressed={subject}
              aria-label="Hiện nhân vật"
              title="Hiện nhân vật"
              onClick={() => {
                view.subject = !view.subject;
                showSubject(view.subject);
                refresh();
              }}
            >
              <Icon name="visible" />
            </button>
            <button
              aria-pressed={grid}
              aria-label="Lưới căn ảnh"
              title="Lưới căn ảnh"
              onClick={() => showGrid((v) => !v)}
            >
              <Icon name="grid" />
            </button>
            <button
              aria-label="Đặt lại góc chụp"
              title="Đặt lại góc chụp"
              onClick={() => {
                view.reset();
                setScale(100);
                refresh();
              }}
            >
              <Icon name="reset" />
            </button>
          </div>
          <div className="ph-foot">
            <div className="ph-hint">
              {error
                ? "Chưa lưu được ảnh. Thử chụp lại."
                : "Kéo để xoay · Chạm để ẩn nút"}
            </div>
            <button
              className="ph-shutter"
              aria-label="Chụp ảnh"
              aria-keyshortcuts="F"
              title="Chụp ảnh (F)"
              disabled={pending}
              ref={shutter}
              onClick={shoot}
            >
              <Icon name="camera" />
            </button>
            <div className="ph-zoom" inert={pending}>
              <button aria-label="Thu nhỏ cảnh" onClick={() => zoom(1 / 1.15)}>
                −
              </button>
              <output aria-label="Độ phóng đại ảnh">{scale}%</output>
              <button aria-label="Phóng to cảnh" onClick={() => zoom(1.15)}>
                +
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
