import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import { OrbitGesture, wheelFactor } from "./lens";
import { symbols } from "./landmarks";
import { stops, type TourSession } from "./tour";
import "./sky-tour.css";

const signs = {
  ...symbols,
  light:
    "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  close: "M5 5l14 14M19 5 5 19",
  land: "M11 3H4v18h7M9 12h12m-5-5 5 5-5 5",
};

function Sign({ name }: { name: keyof typeof signs }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={signs[name]} />
    </svg>
  );
}

function Train() {
  return (
    <svg width="53" height="28" viewBox="0 0 53 28" aria-hidden="true">
      <path
        fill="currentColor"
        d="M7 4h22c9 0 14 4 20 11q4 5-2 5H20l3-5h18l-3-3H7l2-3h22l-2-2H5Z"
      />
      <path fill="#fc7737" d="M6 14h3l-4 6H2zm5 0h3l-4 6H7zm5 0h3l-4 6h-3z" />
      <path fill="currentColor" d="M0 23h49v1H0z" />
    </svg>
  );
}

const short = {
  core: "Lõi",
  desk: "Tác giả",
  plaza: "Vườn",
  sky: "Đài",
  lab: "Thí nghiệm",
};

export default function SkyTour({ session }: { session: TourSession }) {
  return session.scenic ? (
    <ScenicView session={session} />
  ) : (
    <PassengerView session={session} />
  );
}

// Keep one native modal above the live world. Dismiss on click (not
// pointerdown) so a tap cannot reach the floor or start a sword swing.
function ScenicView({ session }: { session: TourSession }) {
  const tap = useRef(false);
  const gesture = useMemo(
    () =>
      new OrbitGesture(session.pan, session.zoom, () => {
        tap.current = true;
      }),
    [session],
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="st-tour st-scenic"
      ref={dialog}
      lang="en"
      aria-label="Cinematic View"
      onCancel={(e) => {
        e.preventDefault();
        session.close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing)
          return;
        if (e.code === "KeyR" || e.code === "Digit0") {
          e.preventDefault();
          session.center();
        } else if (e.code === "KeyT") {
          e.preventDefault();
          if (!e.repeat) session.light();
        } else if (
          [
            "Escape",
            "KeyH",
            "KeyW",
            "KeyA",
            "KeyS",
            "KeyD",
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
            "Space",
            "Enter",
          ].includes(e.code)
        ) {
          e.preventDefault();
          if (!e.repeat) session.close();
        }
      }}
    >
      <button
        className="scenic-return"
        aria-label="Exit Cinematic View"
        aria-keyshortcuts="Escape H"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          tap.current = false;
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.begin(e.pointerId, e.clientX, e.clientY, e.timeStamp);
        }}
        onPointerMove={(e) => gesture.move(e.pointerId, e.clientX, e.clientY)}
        onPointerUp={(e) =>
          gesture.end(e.pointerId, e.clientX, e.clientY, e.timeStamp)
        }
        onPointerCancel={(e) => gesture.cancel(e.pointerId)}
        onLostPointerCapture={(e) => gesture.cancel(e.pointerId)}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.altKey && !e.metaKey)
            session.zoom(wheelFactor(e.deltaY, e.deltaMode));
        }}
        onClick={(e) => {
          if (!e.detail || tap.current) session.close();
          tap.current = false;
        }}
      >
        <span aria-hidden="true">
          <svg
            viewBox="0 0 64 24"
            width="64"
            height="24"
            fill="none"
            stroke="currentColor"
          >
            <path d="M0 14h23l9 7 9-7h23M12 9h13l7-6 7 6h13" />
            <circle cx="32" cy="12" r="2" fill="currentColor" />
          </svg>
          <strong>Cinematic View</strong>
          Drag to look around · R to recenter
          <small>Tap or press Esc to return</small>
        </span>
      </button>
    </dialog>
  );
}

function PassengerView({ session }: { session: TourSession }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lens = useMemo(
    () => new OrbitGesture(session.pan, session.zoom, session.center),
    [session],
  );
  const play = useRef<HTMLButtonElement>(null);
  const { index, playing, progress } = useSyncExternalStore(
    session.subscribe,
    session.snapshot,
    session.snapshot,
  );
  const stop = stops[index];

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    play.current?.focus();
    return () => el.close();
  }, []);

  function key(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation();
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if (
      [
        "KeyR",
        "Digit0",
        "Equal",
        "Minus",
        "NumpadAdd",
        "NumpadSubtract",
        "Numpad0",
      ].includes(e.code)
    ) {
      e.preventDefault();
      if (e.code.endsWith("0") || e.code === "KeyR") session.center();
      else
        session.zoom(
          e.code === "Minus" || e.code === "NumpadSubtract" ? 1 / 1.16 : 1.16,
        );
      return;
    }
    // Keep native activation of the focused control with Space or Enter.
    if (e.code === "Space" && e.target instanceof HTMLButtonElement) return;
    if (
      !["Escape", "ArrowLeft", "ArrowRight", "Space", "KeyF", "KeyT"].includes(
        e.code,
      )
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape") return session.close();
    if (e.code === "Space") return session.toggle();
    if (e.code === "KeyF") return session.land();
    if (e.code === "KeyT") return session.light();
    const next =
      (index + (e.code === "ArrowRight" ? 1 : -1) + stops.length) %
      stops.length;
    session.select(next);
    if (e.target instanceof Element && e.target.closest(".tour-stop"))
      dialog.current
        ?.querySelectorAll<HTMLButtonElement>(".tour-stop")
        [next].focus();
  }

  return (
    <dialog
      className="st-tour"
      ref={dialog}
      aria-label="Tàu trên mây"
      onKeyDown={key}
      onCancel={(e) => {
        e.preventDefault();
        session.close();
      }}
    >
      <div
        className="tour-window"
        title="Kéo để nhìn quanh · Cuộn để thu phóng · Chạm để đặt lại"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          lens.begin(e.pointerId, e.clientX, e.clientY);
        }}
        onPointerMove={(e) => lens.move(e.pointerId, e.clientX, e.clientY)}
        onPointerUp={(e) => lens.end(e.pointerId, e.clientX, e.clientY)}
        onPointerCancel={(e) => lens.cancel(e.pointerId)}
        onLostPointerCapture={(e) => lens.cancel(e.pointerId)}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.altKey && !e.metaKey)
            session.zoom(wheelFactor(e.deltaY, e.deltaMode));
        }}
      />
      <div className="tour-head">
        <div className="tour-badge">
          <Train />
          Tàu trên mây
        </div>
        <button
          className="tour-play"
          ref={play}
          onClick={session.toggle}
          title={playing ? "Tạm dừng (Space)" : "Tiếp tục (Space)"}
          aria-label={playing ? "Tạm dừng tàu" : "Tiếp tục chuyến tàu"}
          aria-pressed={playing}
          aria-keyshortcuts="Space"
        >
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
            <circle
              cx="22"
              cy="22"
              r="19.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              pathLength="1"
              strokeDasharray="1"
              strokeDashoffset={1 - progress}
              transform="rotate(-90 22 22)"
            />
            <path
              fill="currentColor"
              d={playing ? "M16 14h4v16h-4zm8 0h4v16h-4z" : "M16 13l15 9-15 9Z"}
            />
          </svg>
        </button>
        <button
          className="tour-light"
          onClick={session.light}
          aria-label="Đổi ánh sáng"
          aria-keyshortcuts="T"
          title="Đổi ánh sáng (T)"
        >
          <Sign name="light" />
        </button>
        <button
          className="tour-close"
          onClick={session.close}
          aria-label="Trở về vị trí lên tàu"
          aria-keyshortcuts="Escape"
          title="Trở về vị trí lên tàu (Esc)"
        >
          <Sign name="close" />
        </button>
      </div>

      <div className="tour-panel">
        <div className="tour-ticket">
          <div className="tour-info" role="status" aria-atomic="true">
            <span className="tour-number">Ga 0{index + 1}</span>
            <strong>{stop.name}</strong>
            <p>{stop.detail}</p>
          </div>
          <button
            className="tour-land"
            onClick={session.land}
            aria-label={"Xuống tàu tại " + stop.name}
            aria-keyshortcuts="F"
            title={"Xuống tàu tại " + stop.name + " (F)"}
          >
            <Sign name="land" />
            Xuống tàu
            <kbd>F</kbd>
          </button>
        </div>

        <div className="tour-route" role="group" aria-label="Chọn ga">
          {stops.map(({ id, name }, i) => (
            <button
              key={id}
              className="tour-stop"
              data-id={id}
              title={name}
              aria-label={name}
              aria-pressed={index === i}
              onClick={() => session.select(i)}
            >
              <span className="tour-symbol">
                <Sign name={id} />
              </span>
              <span className="tour-name">{name}</span>
              <span className="tour-short">{short[id]}</span>
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
