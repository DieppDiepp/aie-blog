import { useState } from "react";
import { createPortal } from "react-dom";
import "./avatar.css";
import { FittingRoom } from "./FittingRoom";
import type { StageHost } from "./model-stand";

// The overview shows a portrait without loading the WebGL bundle.
function Portrait() {
  const outline = "#231c31",
    coat = "#142d4d",
    hair = "#ebc277",
    shine = "#fff1bc";
  return (
    <svg className="ov-portrait" aria-hidden="true" viewBox="0 0 80 80">
      <g stroke={outline} strokeWidth="1.6" strokeLinejoin="round">
        <path
          fill={hair}
          d="M47 14Q65 -2 71 17L68 12Q79 24 72 48Q68 59 79 64Q62 66 59 39Z"
        />
        <path fill={coat} d="m51 18 6-15 5 12 12-4-12 15z" />
        <path
          fill={hair}
          d="M16 49 9 55 11 32 4 34 13 20 10 18 26 11 21 4 36 8Q52 -2 64 20L70 17 66 29 73 39 65 36 66 55 55 50 52 58 22 59Z"
        />
        <path fill={coat} d="M2 83 8 67 25 60 23 51 56 51 57 59 72 67 79 83Z" />
        <path fill="#d78763" d="M31 49 48 49 48 62 40 71 30 61Z" />
        <path fill="#ffd2ac" d="M17 31Q17 53 39 60Q60 54 61 29L52 13 21 17Z" />
        <path
          fill="#ffac80"
          stroke="none"
          d="M20 27 55 20 59 34 46 27 38 38 35 30 28 36 28 30 19 38Z"
        />
        {[-1, 1].map((s) => (
          <g key={s} transform={"translate(39 41) scale(" + s + " 1)"}>
            <path
              fill="#fffbeb"
              stroke="none"
              d="M4 0Q9 -6 16 -4L14 3Q9 6 5 3Z"
            />
            <ellipse fill="#28b8ab" cx="10" rx="3.8" ry="5" />
            <circle cx="10" cy="-1.2" r="2" fill={outline} />
            <path d="M3 0Q9 -7 18 -6L15 -3Q9 -5 3 0" fill={outline} />
            <path strokeWidth="1.2" d="M5 -8 15 -11" />
            <circle fill="white" stroke="none" cx="8.5" cy="-2" r="1.6" />
            <path stroke="#ea896e" d="M12 6 11 8m4-2-1 2" />
            <rect fill={coat} x="20" y="-9" rx="3" width="7" height="17" />
            <path d="M23 -6V4" />
          </g>
        ))}
        <path d="M36 51q3 2 6 0" strokeWidth="1.1" fill="none" />
        <path
          fill={hair}
          d="M15 43Q4 8 35 7Q63 3 64 32L59 48 55 31 57 40Q45 29 45 20L35 35 36 25 24 36 26 27 19 39 20 58Z"
        />
        <path
          stroke="none"
          fill={shine}
          d="M18 23Q30 8 45 13L31 16 33 17 23 22 26 18ZM45 14Q55 13 61 25L53 20 55 24Z"
        />
        <path stroke="#36547b" strokeWidth="2.3" d="m49 25 10-6m-7 9 9-6" />
        <path fill={outline} d="m23 60 17 10 16-11-5 22H28Z" />
        <path
          d="M11 62 17 55 37 68 34 79 19 71ZM65 62 60 55 43 68 47 79 60 72Z"
          fill="#fff9e4"
        />
        <path stroke="#f5ce81" strokeWidth="3" d="M13 67 29 76M57 73l10-6" />
        <path
          fill="#2bcec2"
          stroke="#ffe4a1"
          strokeWidth="2"
          d="m40 64 5 7-5 7-5-7z"
        />
      </g>
    </svg>
  );
}

export function CharacterPreview({ host }: { host?: StageHost }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ft-open"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Portrait />
        Xem nhân vật 3D
        <svg
          width="19"
          height="19"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10" />
        </svg>
      </button>
      {open &&
        createPortal(
          <FittingRoom host={host} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
