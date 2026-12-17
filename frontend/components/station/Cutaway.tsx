import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Texture } from "three";
import type { Exhibit } from "./cutaway";
import type { CutawayModel } from "./cutaway-model";
import type { Cue } from "./sound";
import "./cutaway.css";

export type BenchSession = {
  exhibit: Exhibit;
  path: string;
  environment: Texture;
  canvas: HTMLCanvasElement;
  attach: (model: CutawayModel | null) => void;
  wake: () => void;
  close: () => void;
  play: (cue: Cue) => void;
};
function Layers() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5" />
    </svg>
  );
}
export function ModelButton({ open }: { open: () => void }) {
  return (
    <button
      className="bench-key"
      aria-haspopup="dialog"
      aria-keyshortcuts="I"
      onClick={open}
    >
      <Layers /> Mô hình 3D <kbd>I</kbd>
    </button>
  );
}
export function Cutaway({ session }: { session: BenchSession }) {
  const dialog = useRef<HTMLDialogElement>(null),
    mark = useRef<HTMLSpanElement>(null),
    windowRef = useRef<HTMLDivElement>(null),
    article = useRef<HTMLAnchorElement>(null);
  const model = useRef<CutawayModel | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const [index, select] = useState(0),
    [split, toggle] = useState(true),
    [status, show] = useState<"loading" | "ready" | "error">("loading");
  const { exhibit, play, close, wake } = session;
  const note = exhibit.parts[index];
  useLayoutEffect(() => {
    const root = dialog.current!,
      windowEl = windowRef.current!;
    root.showModal();
    windowEl.focus({ preventScroll: true });
    let disposed = false;
    const resize = () => {
      const viewport = session.canvas.getBoundingClientRect(),
        r = windowEl.getBoundingClientRect();
      model.current?.layout(
        viewport.width,
        viewport.height,
        r.left - viewport.left,
        r.top - viewport.top,
        r.width,
        r.height,
      );
      wake();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(windowEl);
    observer.observe(session.canvas);
    root.addEventListener("scroll", resize);
    import("./cutaway-model")
      .then(({ cutawayModel }) => {
        if (disposed) return;
        const m = (model.current = cutawayModel(
          exhibit.topic,
          session.environment,
          (x, y) => {
            const tag = mark.current;
            if (!tag) return;
            tag.style.top = 100 * y + "%";
            tag.style.width = 100 * (x < 0.49 ? x : 1 - x) + "%";
            tag.dataset.edge = x < 0.49 ? "left" : "right";
          },
        ));
        resize();
        session.attach(m);
        show("ready");
      })
      .catch(() => {
        if (!disposed) show("error");
      });
    return () => {
      disposed = true;
      observer.disconnect();
      root.removeEventListener("scroll", resize);
      session.attach(null);
      model.current?.dispose();
      model.current = null;
      root.close();
    };
  }, [session, exhibit, wake]);
  useLayoutEffect(() => {
    model.current?.configure(index, split);
    wake();
  }, [status, index, split, wake]);
  function choose(i: number) {
    select((i + 3) % 3);
    play("pick");
  }
  function separate() {
    toggle(!split);
    play(split ? "retract" : "slide");
  }
  function reset() {
    model.current?.reset();
    wake();
    play("confirm");
  }
  function key(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    switch (e.code) {
      case "ArrowLeft":
        choose(index - 1);
        break;
      case "ArrowRight":
        choose(index + 1);
        break;
      case "KeyI":
        if (!e.repeat) close();
        break;
      case "KeyF":
        if (!e.repeat) article.current?.click();
        break;
      case "KeyR":
        if (!e.repeat) reset();
        break;
      case "Space":
        if (e.target instanceof HTMLButtonElement) return;
        if (!e.repeat) separate();
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  return (
    <dialog
      ref={dialog}
      className="st-cutaway"
      aria-labelledby="bench-name"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={key}
      data-status={status}
    >
      <header>
        <div>
          <span>
            <i /> Kho tri thức <b>/</b> Mô hình 3D
          </span>
          <h2 id="bench-name">{exhibit.name}</h2>
        </div>
        <button onClick={close} aria-label="Trở về máy trích xuất">
          <kbd>Esc</kbd>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 5 14 14M19 5 5 19" />
          </svg>
        </button>
      </header>
      <div className="bench-bay">
        <div
          className="bench-port"
          ref={windowRef}
          tabIndex={0}
          role="group"
          aria-label="Kéo để xoay mô hình. Chọn bộ phận bằng cách chạm hoặc dùng phím mũi tên trái, phải."
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            const x = e.clientX - d.x,
              y = e.clientY - d.y;
            if (!d.moved && Math.hypot(x, y) < 5) return;
            d.moved = true;
            d.x = e.clientX;
            d.y = e.clientY;
            model.current?.rotate(x * 0.009, y * 0.006);
            wake();
          }}
          onLostPointerCapture={(e) => {
            if (drag.current?.id === e.pointerId) drag.current = null;
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (d?.id !== e.pointerId) return;
            drag.current = null;
            if (d.moved) return;
            const r = session.canvas.getBoundingClientRect();
            const i =
              model.current?.pick(
                (e.clientX - r.left) / r.width,
                (e.clientY - r.top) / r.height,
              ) ?? -1;
            if (i !== -1) choose(i);
          }}
        >
          <span ref={mark} className="bench-trace" aria-hidden="true">
            <b>0{index + 1}</b>
          </span>
          {status !== "ready" && (
            <span role="status">
              {status === "error"
                ? "Chưa tải được mô hình"
                : "Đang dựng mô hình…"}
            </span>
          )}
        </div>
        <div className="bench-tools">
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 14v6m-3-3 3 3 3-3M7 17c-7-2-6-7 0-8m10 8c7-2 6-7 0-8M12 10V4m-3 3 3-3 3 3" />
            </svg>
            Kéo để xoay
          </span>
          <button
            onClick={separate}
            disabled={status !== "ready"}
            aria-pressed={split}
          >
            <Layers />
            {split ? "Ghép lại" : "Tách lớp"}
          </button>
          <button
            onClick={reset}
            disabled={status !== "ready"}
            aria-label="Đặt lại góc mô hình"
            title="Đặt lại góc mô hình (R)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7" />
            </svg>
          </button>
        </div>
      </div>
      <section className="bench-notes">
        <div className="bench-legend">
          Bộ phận <i /> <b>0{index + 1}</b> / 03
        </div>
        <div className="bench-parts">
          {exhibit.parts.map((item, i) => (
            <button
              key={item.anchor}
              onClick={() => choose(i)}
              aria-pressed={index === i}
            >
              <small>0{i + 1}</small>
              {item.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h3>{note.title}</h3>
          <p>{note.body}</p>
        </div>
        <a ref={article} href={session.path + "#" + note.anchor}>
          <kbd>F</kbd>Đọc mục {note.anchor.split("-")[0]}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </a>
      </section>
    </dialog>
  );
}
