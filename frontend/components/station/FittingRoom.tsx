import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Avatar } from "./walk-options";
import type { Action, StageHost, StageView } from "./model-stand";
import type { mountStand } from "./fitting-stage";
import "./fitting.css";

const modes = { idle: "Đứng", run: "Chạy", jump: "Nhảy", dash: "Lướt" };
const faces = { calm: "Tự nhiên", wink: "Nháy mắt", smile: "Cười tươi" };
const icons = {
  inspect: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10",
  play: "M7 4l12 8-12 8Z",
  pause: "M8 5v14m8-14v14",
  view: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M9 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0",
  smile:
    "M22 12a10 10 0 1 0-20 0a10 10 0 1 0 20 0M8 14q4 5 8 0M8 9h.4M15.6 9h.4",
  close: "M5 5l14 14M5 19 19 5",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  check: "M4 12l5 5L20 6",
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

type Props = {
  avatar: Avatar;
  choose: (id: Avatar) => void;
  host?: StageHost;
  portrait: (id: Avatar) => React.ReactNode;
};
export function FittingButton({
  disabled,
  ...props
}: Props & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Xem nhân vật 3D"
        className="ft-open"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Icon id="inspect" />
        <span>Xem 3D</span>
      </button>
      {open &&
        createPortal(
          <FittingRoom {...props} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
function FittingRoom({
  avatar,
  choose,
  portrait,
  host,
  close,
}: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof mountStand> | null>(null);
  const drag = useRef<{ id: number; x: number } | null>(null);
  const [view, set] = useState<StageView>(() => ({
    avatar,
    action: "idle",
    near: false,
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
  function stop(e: React.PointerEvent) {
    if (e.pointerId === drag.current?.id) drag.current = null;
  }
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
          if (e.button !== 0 || drag.current || busy) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX };
        }}
        onPointerMove={(e) => {
          const p = drag.current;
          if (!p || p.id !== e.pointerId) return;
          turn((e.clientX - p.x) * 0.012);
          p.x = e.clientX;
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
          Chọn <em>nhân vật</em>
        </h2>
        <div role="group" aria-label="Nhân vật xem trước" className="ft-people">
          {(["male", "female"] as const).map((id, i) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === view.avatar}
              onClick={() => update({ avatar: id })}
            >
              {portrait(id)}
              <span>
                <small aria-hidden="true">0{i + 1}</small>
                {id === "male" ? "Nam" : "Nữ"}
              </span>
              <b aria-hidden="true" />
            </button>
          ))}
        </div>
      </aside>
      {busy && (
        <div className="ft-status" role="status">
          {status === "loading"
            ? "Đang dựng nhân vật…"
            : "Không mở được mô hình 3D. Bạn vẫn có thể chọn nhân vật."}
        </div>
      )}
      <div className="ft-look" inert={busy}>
        <button
          type="button"
          aria-label={view.near ? "Toàn thân" : "Cận cảnh"}
          aria-pressed={view.near}
          onClick={() => update({ near: !view.near })}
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
        <span>Kéo để xoay</span>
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
          disabled={view.action === "idle"}
          aria-label={view.paused ? "Phát chuyển động" : "Tạm dừng chuyển động"}
          onClick={() => update({ paused: !view.paused })}
        >
          <Icon id={view.paused || view.action === "idle" ? "play" : "pause"} />
        </button>
      </div>
      <button
        type="button"
        className="ft-confirm"
        onClick={() => {
          choose(view.avatar);
          close();
        }}
      >
        <Icon id="check" />
        Chọn {view.avatar === "male" ? "Nam" : "Nữ"}
      </button>
    </dialog>
  );
}
