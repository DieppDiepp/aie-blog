import { useLayoutEffect, useEffect, useRef, useState, useMemo } from "react";
import type { Action, StageHost, StageView } from "./model-stand";
import type { mountStand } from "./fitting-stage";
import { OrbitGesture, wheelFactor } from "./lens";
import "./fitting.css";

const modes = { idle: "Đứng", run: "Chạy", jump: "Nhảy", dash: "Lướt" };
const faces = { calm: "Tự nhiên", wink: "Nháy mắt", smile: "Cười tươi" };
const icons = {
  play: "M7 4l12 8-12 8Z",
  pause: "M8 5v14m8-14v14",
  view: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M9 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0",
  smile:
    "M22 12a10 10 0 1 0-20 0a10 10 0 1 0 20 0M8 14q4 5 8 0M8 9h.4M15.6 9h.4",
  close: "M5 5l14 14M5 19 19 5",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
};
function Icon({ id }: { id: keyof typeof icons }) {
  return (
    <svg
      width="21"
      height="21"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[id]} />
    </svg>
  );
}

export function FittingRoom({
  host,
  close,
}: {
  host?: StageHost;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof mountStand> | null>(null);
  const [view, set] = useState<StageView>(() => ({
    action: "idle",
    near: false,
    zoom: 1,
    paused: matchMedia("(prefers-reduced-motion: reduce)").matches,
    expression: "calm",
  }));
  const newest = useRef(view);
  const [status, show] = useState<"loading" | "ready" | "failed">("loading");
  const busy = status !== "ready";
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    newest.current = view;
    stage.current?.update(view);
  }, [view]);
  useEffect(() => {
    let active = true;
    const surface = canvas.current;
    function unavailable() {
      if (!active) return;
      active = false;
      stage.current?.dispose();
      stage.current = null;
      show("failed");
    }
    surface?.addEventListener("webglcontextlost", unavailable);
    import("./fitting-stage")
      .then(({ mountStand }) => {
        if (!active) return;
        stage.current = mountStand(
          area.current!,
          canvas.current,
          newest.current,
          host,
        );
        show("ready");
      })
      .catch(unavailable);
    return () => {
      active = false;
      surface?.removeEventListener("webglcontextlost", unavailable);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [host]);
  function update(next: Partial<StageView>) {
    set((old) => ({ ...old, ...next }));
  }
  function turn(angle: number) {
    stage.current?.rotate(angle);
  }
  function zoom(factor: number) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    set((old) => {
      const zoom = Math.max(1, Math.min(5, (old.zoom ?? 1) * factor));
      return zoom === old.zoom ? old : { ...old, zoom, near: zoom > 1 };
    });
  }
  const orbit = useMemo(
    () =>
      new OrbitGesture(
        (dx) => turn(dx * 0.012),
        zoom,
        () => {},
      ),
    [],
  );
  function stop(e: React.PointerEvent) {
    orbit.cancel(e.pointerId);
  }
  useEffect(() => {
    const el = area.current!;
    function wheel(e: WheelEvent) {
      if (!stage.current) return;
      e.preventDefault();
      e.stopPropagation();
      zoom(wheelFactor(e.deltaY, e.deltaMode));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  return (
    <dialog
      className="ft-room"
      aria-labelledby="ft-title"
      ref={dialog}
      data-shared={!!host}
      data-state={status}
      data-near={view.near}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing)
          return;
        if (!busy && ["+", "=", "-", "0"].includes(e.key)) {
          e.preventDefault();
          if (e.key === "0") update({ near: false, zoom: 1 });
          else zoom(e.key === "-" ? 1 / 1.15 : 1.15);
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          turn(e.key === "ArrowLeft" ? -0.14 : 0.14);
        }
      }}
    >
      {!host && (
        <canvas
          ref={canvas}
          aria-hidden="true"
          onContextMenu={(e) => e.preventDefault()}
        />
      )}
      <div className="ft-frame" aria-hidden="true" />
      <div
        ref={area}
        className="ft-space"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (e.button !== 0 || busy) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          orbit.begin(e.pointerId, e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          orbit.move(e.pointerId, e.clientX, e.clientY);
        }}
        onLostPointerCapture={stop}
        onPointerUp={stop}
        onPointerCancel={stop}
      />
      <header>
        <span>
          <i />
          Trạm tri thức
        </span>
        <button type="button" aria-label="Đóng xem trước" onClick={close}>
          <Icon id="close" />
        </button>
      </header>
      <aside>
        <h2 id="ft-title">
          Vũ điệu <em>lưỡi kiếm</em>
        </h2>
      </aside>
      {busy && (
        <div className="ft-status" role="status">
          {status === "loading"
            ? "Đang dựng nhân vật…"
            : "Không mở được mô hình 3D."}
        </div>
      )}
      <div className="ft-look" inert={busy}>
        <button
          type="button"
          aria-label={view.near ? "Toàn thân" : "Cận cảnh"}
          aria-pressed={view.near}
          onClick={() => update({ near: !view.near, zoom: view.near ? 1 : 3 })}
        >
          <Icon id="view" />
          <span>{view.near ? "Toàn thân" : "Cận cảnh"}</span>
        </button>
        <button
          type="button"
          aria-label={"Đổi biểu cảm · " + faces[view.expression]}
          onClick={() =>
            update({
              expression:
                view.expression === "calm"
                  ? "wink"
                  : view.expression === "wink"
                    ? "smile"
                    : "calm",
            })
          }
        >
          <Icon id="smile" />
          <span>{faces[view.expression]}</span>
        </button>
      </div>
      <div className="ft-turn" inert={busy}>
        <button
          type="button"
          aria-label="Xoay sang trái"
          onClick={() => turn(-Math.PI / 6)}
        >
          <Icon id="left" />
        </button>
        <button
          type="button"
          aria-label="Xoay sang phải"
          onClick={() => turn(Math.PI / 6)}
        >
          <Icon id="right" />
        </button>
      </div>
      <div
        className="ft-motion"
        role="group"
        aria-label="Thử chuyển động"
        inert={busy}
      >
        <span>Kéo để xoay · Cuộn hoặc chụm để zoom</span>
        {(Object.keys(modes) as Action[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === view.action}
            onClick={() => update({ action: id })}
          >
            {modes[id]}
          </button>
        ))}
        <button
          type="button"
          disabled={view.action === "idle" && !view.near}
          aria-label={view.paused ? "Phát chuyển động" : "Tạm dừng chuyển động"}
          onClick={() => update({ paused: !view.paused })}
        >
          <Icon
            id={
              view.paused || (view.action === "idle" && !view.near)
                ? "play"
                : "pause"
            }
          />
        </button>
      </div>
    </dialog>
  );
}
