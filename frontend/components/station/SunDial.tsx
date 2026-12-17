import { useEffect, useRef } from "react";
import { cyclePeriod, lightName, type Period } from "./daylight";
import "./sundial.css";

function Disc({ period }: { period: Period }) {
  return (
    <svg
      aria-hidden="true"
      width="23"
      height="23"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {period === "day" ? (
        <>
          <circle cx="12" cy="12" r="4.4" fill="currentColor" />
          <path d="M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M5 5l1.8 1.8M17.2 17.2 19 19M5 19l1.8-1.8M17.2 6.8 19 5" />
        </>
      ) : period === "dusk" ? (
        <>
          <path d="M6.5 14a5.5 5.5 0 0 1 11 0Z" fill="currentColor" />
          <path d="M2 14h20M5 17.4h14M9 20.5h6M12 3v2.5M4.3 6.4l1.8 1.8M19.7 6.4l-1.8 1.8" />
        </>
      ) : (
        <>
          <path
            d="M10 3.3a9 9 0 1 0 10.7 10.8A8.6 8.6 0 0 1 10 3.3Z"
            fill="currentColor"
          />
          <path
            d="m17 3 .8 3.1L21 7l-3.2.8L17 11l-.8-3.2L13 7l3.2-.9Z"
            strokeWidth=".6"
            fill="currentColor"
          />
        </>
      )}
    </svg>
  );
}

export default function SunDial({
  period,
  change,
}: {
  period: Period;
  change: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        e.code !== "KeyT" ||
        e.repeat ||
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.isComposing ||
        !document.hasFocus() ||
        document.querySelector(
          ".st-overlay,.st-tour,.st-photo,.st-atlas,.st-atlas-pending",
        ) ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      e.preventDefault();
      button.current?.click();
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  const next = lightName[cyclePeriod(period)];
  return (
    <button
      type="button"
      ref={button}
      className="st-sundial"
      data-period={period}
      aria-keyshortcuts="T"
      onClick={change}
      aria-label={"Đổi ánh sáng từ " + lightName[period] + " sang " + next}
      title={"Đổi ánh sáng · " + next + " (T)"}
    >
      <Disc period={period} />
      <span aria-live="polite">{lightName[period]}</span>
      <kbd>T</kbd>
    </button>
  );
}

export function CameraButton({ open }: { open: () => void }) {
  return (
    <button
      className="st-camera"
      onClick={open}
      aria-label="Máy ảnh"
      aria-keyshortcuts="P"
      title="Máy ảnh (P)"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0" />
      </svg>
    </button>
  );
}
