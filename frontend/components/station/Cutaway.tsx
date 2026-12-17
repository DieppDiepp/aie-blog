import type { ReaderStage } from "./reader-stage";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { Texture } from "three";
import type { Exhibit } from "./cutaway";
import type { CutawayModel } from "./cutaway-model";
import type { Cue } from "./sound";
import "./cutaway.css";
import { positionSignal, useExample, WireDiagram } from "./ExampleFlow";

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
export type ReaderBench = Pick<
  BenchSession,
  "exhibit" | "path" | "close" | "play"
> & { reader: true; initial: number };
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
export function Cutaway({ session }: { session: BenchSession | ReaderBench }) {
  const paper = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReaderStage>(null);
  const reader = "reader" in session;
  const wake = useCallback(() => {
    if (reader) stage.current?.wake();
    else session.wake();
  }, [session, reader]);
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
  const wire = useRef<SVGSVGElement>(null);
  const [picked, select] = useState(reader ? session.initial : 0),
    [split, toggle] = useState(true),
    [status, show] = useState<"loading" | "ready" | "error">("loading");
  const { exhibit, play, close } = session;
  const example = useExample(exhibit);
  const index = example.note?.part ?? picked;
  const part = exhibit.parts[index];
  const note = example.note ?? part;
  const from = exhibit.steps[example.step - 1]?.part ?? -1;
  useLayoutEffect(() => {
    const root = dialog.current!,
      windowEl = windowRef.current!;
    root.showModal();
    windowEl.focus({ preventScroll: true });
    let disposed = false;
    const canvas = reader ? paper.current! : session.canvas;
    function release() {
      if (!reader) session.attach(null);
      model.current?.dispose();
      model.current = null;
      stage.current?.dispose();
      stage.current = null;
    }
    function fallback() {
      if (disposed) return;
      release();
      show("error");
    }
    const resize = () => {
      const viewport = canvas.getBoundingClientRect(),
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
    observer.observe(canvas);
    root.addEventListener("scroll", resize);
    Promise.all([
      import("./cutaway-model"),
      reader ? import("./reader-stage") : null,
    ])
      .then(([{ cutawayModel }, runtime]) => {
        if (disposed) return;
        if (runtime) {
          stage.current = runtime.readerStage(canvas, fallback);
          if (!stage.current) return fallback();
        }
        const m = (model.current = cutawayModel(
          exhibit.topic,
          reader ? (stage.current?.environment ?? null) : session.environment,
          (x, y, fromX, fromY) => {
            if (wire.current) positionSignal(wire.current, fromX, fromY, x, y);
            const tag = mark.current;
            if (!tag) return;
            tag.style.top = 100 * y + "%";
            tag.style.width = 100 * (x < 0.49 ? x : 1 - x) + "%";
            tag.dataset.edge = x < 0.49 ? "left" : "right";
          },
        ));
        resize();
        if (reader) stage.current?.attach(m);
        else session.attach(m);
        show("ready");
      })
      .catch(fallback);
    return () => {
      disposed = true;
      observer.disconnect();
      root.removeEventListener("scroll", resize);
      release();
      root.close();
    };
  }, [session, exhibit, wake, reader]);
  useLayoutEffect(() => {
    model.current?.configure(index, split, from);
    wake();
  }, [status, index, split, wake, from, example.step]);
  function choose(i: number) {
    example.jump(-1);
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
        if (example.active) example.jump(Math.max(0, example.step - 1));
        else choose(index - 1);
        break;
      case "ArrowRight":
        if (example.active)
          example.jump(Math.min(example.last, example.step + 1));
        else choose(index + 1);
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
        if (!e.repeat) {
          if (example.active) example.toggle();
          else if (status === "ready") separate();
        }
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  return (
    <>
      {reader && (
        <canvas className="reader-model-stage" aria-hidden="true" ref={paper} />
      )}
      <dialog
        data-reader={reader ? "" : undefined}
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
              <i /> Kho tri thức <b>/</b>{" "}
              {status === "error" ? "Sơ đồ 2D" : "Mô hình 3D"}
            </span>
            <h2 id="bench-name">{exhibit.name}</h2>
          </div>
          <button
            onClick={close}
            aria-label={reader ? "Trở về bài viết" : "Trở về máy trích xuất"}
          >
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
            aria-label={
              example.active
                ? "Dùng mũi tên trái và phải để chuyển bước. Phím cách để phát hoặc dừng."
                : status === "error"
                  ? "Chọn bộ phận trong sơ đồ."
                  : "Kéo để xoay mô hình. Chọn bộ phận bằng cách chạm hoặc dùng phím mũi tên trái, phải."
            }
            onPointerDown={(e) => {
              if (status !== "ready" || !e.isPrimary || e.button !== 0) return;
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
              const r = (
                reader ? paper.current! : session.canvas
              ).getBoundingClientRect();
              const i =
                model.current?.pick(
                  (e.clientX - r.left) / r.width,
                  (e.clientY - r.top) / r.height,
                ) ?? -1;
              if (i !== -1) choose(i);
            }}
          >
            <span ref={mark} className="bench-trace" aria-hidden="true">
              <b>{example.active ? part.label : "0" + (index + 1)}</b>
            </span>
            {status === "loading" && (
              <span role="status">Đang dựng mô hình…</span>
            )}
            {status === "error" && (
              <WireDiagram exhibit={exhibit} index={index} choose={choose} />
            )}
            {status === "ready" && from >= 0 && from !== index && (
              <svg
                ref={wire}
                aria-hidden="true"
                className="flow-wire"
                data-playing={example.playing}
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
              >
                <g>
                  <path className="flow-base" />
                  <path />
                  <path className="flow-travel" pathLength="1" />
                </g>
                <path className="flow-head" d="M14 0 -10 11 -7 0 -10 -11Z" />
              </svg>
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
            {example.active ? (
              <>
                Mô phỏng <i /> <b>0{example.step + 1}</b> / 0
                {exhibit.steps.length}
              </>
            ) : (
              <>
                Bộ phận <i /> <b>0{index + 1}</b> / 03
              </>
            )}
          </div>
          {example.active ? (
            example.transport
          ) : (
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
          )}
          <div aria-live="polite" aria-atomic="true">
            <h3>{note.title}</h3>
            <p>{note.body}</p>
          </div>
          <div className="flow-actions">
            <a
              ref={article}
              href={session.path + "#" + part.anchor}
              onClick={(e) => {
                if (
                  !reader ||
                  e.button !== 0 ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.altKey ||
                  e.shiftKey
                )
                  return;
                e.preventDefault();
                close();
                requestAnimationFrame(() => {
                  const heading = document.getElementById(part.anchor);
                  if (!heading) return;
                  if (location.hash !== "#" + part.anchor)
                    location.hash = part.anchor;
                  // Stop any page-wide smooth scroll before focus returns. Opening
                  // another model immediately must not interrupt a long glide.
                  heading.scrollIntoView({
                    block: "start",
                    behavior: "instant",
                  });
                  heading
                    .querySelector("button")
                    ?.focus({ preventScroll: true });
                });
              }}
            >
              <kbd>F</kbd>Đọc mục {part.anchor.split("-")[0]}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            </a>
            <button
              className="flow-start"
              disabled={status === "loading"}
              onClick={() => {
                if (example.active) choose(index);
                else {
                  toggle(true);
                  example.start();
                  play("pick");
                }
                windowRef.current?.focus({ preventScroll: true });
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d={
                    example.active
                      ? "M20 7H5m6-5-6 5 6 5M5 17h15m-6-5 6 5-6 5"
                      : "M5 3v18l15-9Z"
                  }
                />
              </svg>
              {example.active ? "Bộ phận" : "Chạy thử"}
            </button>
          </div>
        </section>
      </dialog>
    </>
  );
}
