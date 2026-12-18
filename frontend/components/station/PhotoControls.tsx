import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { OrbitGesture, wheelFactor } from "./lens";
import type { PhotoSession } from "./viewfinder";
import { lightName, type Period } from "./daylight";
import { ArchiveFrames, shots } from "./ArchiveFrames";
import "./viewfinder.css";

const expressions = { calm: "Tự nhiên", wink: "Nháy mắt", smile: "Cười tươi" };
const icons = {
  well: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  smile:
    "M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0M8 14q4 5 8 0M8 9h.5M15.5 9h.5",
  face: "M8 3H4v4M16 3h4v4M8 21H4v-4M16 21h4v-4M8 10a4 4 0 1 0 8 0a4 4 0 1 0-8 0M6 18q6-7 12 0",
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
  const [expression, setExpression] =
    useState<keyof typeof expressions>("calm");
  function changeExpression() {
    if (!("subject" in view) || !view.portrait || pending || picture) return;
    const next =
      expression === "calm" ? "wink" : expression === "wink" ? "smile" : "calm";
    view.portrait.expression = next;
    setExpression(next);
    refresh();
  }
  const [portrait, setPortrait] = useState(false);
  const [well, setWell] = useState(false);
  const [depth, setDepth] = useState(0);
  const [subject, showSubject] = useState(true);
  const [grid, showGrid] = useState(false);
  const [picture, review] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const machine = "time" in view ? view : null;
  const [time, setTime] = useState(machine?.time ?? 0);
  function seek(ms: number) {
    if (!machine || pending || picture) return;
    machine.time = ms;
    setTime(ms);
    refresh();
  }
  const [scale, setScale] = useState(
    machine ? Math.round(machine.lens.zoom * 100) : 100,
  );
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
    if ("subject" in view && view.well)
      setDepth(Math.round(view.well.descent * 100));
    refresh();
  }
  function zoom(factor: number) {
    view.zoom(factor);
    setScale(
      Math.round(
        ("camera" in view ? view.magnification : view.lens.zoom) * 100,
      ),
    );
    refresh();
  }
  function switchLens(mode: "portrait" | "well") {
    if (!("subject" in view) || pending || picture) return;
    gesture.cancel();
    if (mode === "well") view.toggleWell();
    else view.togglePortrait();
    setWell(!!view.well);
    setDepth(Math.round((view.well?.descent ?? 0) * 100));
    setPortrait(!!view.portrait);
    setScale(Math.round(view.magnification * 100));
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
      if (portrait && e.code === "KeyE") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) changeExpression();
        return;
      }
      if (!machine && (e.code === "KeyV" || e.code === "KeyG")) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) switchLens(e.code === "KeyV" ? "portrait" : "well");
        return;
      }
      if (machine && /^Digit[1-4]$/.test(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) seek(shots[Number(e.code.slice(-1)) - 1].time);
        return;
      }
      if (
        (machine || well) &&
        e.target instanceof HTMLInputElement &&
        e.target.type === "range" &&
        e.code.startsWith("Arrow")
      )
        return;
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
        if (!machine && !e.repeat) light();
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
      aria-label={machine ? "Máy ảnh kho trích xuất" : "Máy ảnh quảng trường"}
      data-minimal={minimal && !picture}
      onCancel={(e) => {
        e.preventDefault();
        picture ? again() : close();
      }}
    >
      {picture ? (
        <div className="ph-review">
          <img
            src={picture}
            alt={
              machine
                ? "Ảnh vừa chụp trong kho trích xuất"
                : "Ảnh vừa chụp tại quảng trường"
            }
          />
          <div>
            <button onClick={again}>← Chụp lại</button>
            <a
              ref={save}
              href={picture}
              download={
                machine
                  ? "AIE-extraction-" + time + ".png"
                  : (portrait ? "AIE-portrait-" : well ? "AIE-well-" : "AIE-") +
                    period +
                    ".png"
              }
            >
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
            {"subject" in view && (
              <>
                <button
                  type="button"
                  className="ph-well"
                  title="Giếng tri thức (G)"
                  aria-pressed={well}
                  aria-keyshortcuts="G"
                  onClick={() => switchLens("well")}
                >
                  <Icon name="well" />
                  Soi giếng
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
                {portrait ? (
                  <button
                    className="ph-expression"
                    aria-keyshortcuts="E"
                    aria-label={"Đổi biểu cảm · " + expressions[expression]}
                    title="Đổi biểu cảm (E)"
                    onClick={changeExpression}
                  >
                    <Icon name="smile" />
                    {expressions[expression]}
                  </button>
                ) : (
                  !well && (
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
                  )
                )}
              </>
            )}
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
                setDepth(0);
                setScale(100);
                refresh();
              }}
            >
              <Icon name="reset" />
            </button>
          </div>
          {well && "subject" in view && (
            <label className="ph-descent">
              <span>Miệng giếng</span>
              <input
                type="range"
                min={0}
                max={100}
                value={depth}
                aria-label="Độ sâu máy ảnh"
                aria-valuetext={depth + "% hành trình"}
                disabled={pending}
                onChange={(e) => {
                  const value = e.currentTarget.valueAsNumber;
                  view.well?.descend(value / 100);
                  setDepth(value);
                  refresh();
                }}
              />
              <span>Tầng máy</span>
            </label>
          )}
          {machine && (
            <ArchiveFrames time={time} seek={seek} pending={pending} />
          )}
          <div className="ph-foot" data-plaza={!machine}>
            {!machine && (
              <button
                type="button"
                className="ph-mode"
                aria-pressed={portrait}
                aria-keyshortcuts="V"
                title="Chân dung (V)"
                disabled={pending}
                onClick={() => switchLens("portrait")}
              >
                <Icon name="face" />
                Chân dung
              </button>
            )}
            <div className="ph-hint">
              {error ? (
                "Chưa lưu được ảnh. Thử chụp lại."
              ) : (
                <>
                  {portrait
                    ? "Kéo để xoay nhân vật"
                    : well
                      ? "Kéo dọc để lên xuống"
                      : "Kéo để xoay"}{" "}
                  · <span className="ph-pointer-help">H ẩn nút · F chụp</span>
                  <span className="ph-touch-help">Chạm để ẩn nút</span>
                </>
              )}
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
