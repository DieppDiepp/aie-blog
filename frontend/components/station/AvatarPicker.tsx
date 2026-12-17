import { useEffect, useState } from "react";
import { loadOptions, saveOptions, type Avatar } from "./walk-options";
import "./avatar.css";
import { FittingButton } from "./FittingRoom";
import type { StageHost } from "./model-stand";

// Small vector portraits keep the landing page independent of the WebGL
// bundle. The hair, clips, headset and eyes follow the two real rigs.
function Portrait({ tied }: { tied: boolean }) {
  const outline = "#231c31",
    coat = tied ? "#36547b" : "#f26022",
    hair = tied ? "#eac277" : "#303353",
    shine = tied ? "#fff1bc" : "#726d9e";
  return (
    <svg aria-hidden="true" viewBox="0 0 80 80">
      <g stroke={outline} strokeWidth="1.6" strokeLinejoin="round">
        {tied && (
          <>
            <path
              fill={hair}
              d="M47 14Q65 -2 71 17L68 12Q79 24 72 48Q68 59 79 64Q62 66 59 39Z"
            />
            <path fill={coat} d="m51 18 6-15 5 12 12-4-12 15z" />
          </>
        )}
        <path
          fill={hair}
          d="M16 49 9 55 11 32 4 34 13 20 10 18 26 11 21 4 36 8Q52 -2 64 20L70 17 66 29 73 39 65 36 66 55 55 50 52 58 22 59Z"
        />
        <path
          fill="#ffebcb"
          d="M2 83 8 67 25 60 23 51 56 51 57 59 72 67 79 83Z"
        />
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
            <ellipse
              fill={tied ? "#439cce" : "#ef9034"}
              cx="10"
              rx="3.8"
              ry={tied ? 5 : 4}
            />
            <circle cx="10" cy="-1.2" r="2" fill={outline} />
            <path
              d={tied ? "M3 0Q9 -7 18 -6L15 -3Q9 -5 3 0" : "M3 -2 18 -5 15 -3Z"}
              fill={outline}
            />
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
          d={
            tied
              ? "M15 43Q4 8 35 7Q63 3 64 32L59 48 55 31 57 40Q45 29 45 20L35 35 36 25 24 36 26 27 19 39 20 58Z"
              : "M14 30Q14 9 37 7Q50 3 60 18L69 26 62 24 64 36 56 30 57 36 46 23 44 33 40 25 32 39 33 26 22 35 24 30 17 43Z"
          }
        />
        <path
          stroke="none"
          fill={shine}
          d="M18 23Q30 8 45 13L31 16 33 17 23 22 26 18ZM45 14Q55 13 61 25L53 20 55 24Z"
        />
        {tied && (
          <path stroke="#36547b" strokeWidth="2.3" d="m49 25 10-6m-7 9 9-6" />
        )}
        <path fill={outline} d="m23 60 17 10 16-11-5 22H28Z" />
        <path
          d="M11 62 17 55 37 68 34 79 19 71ZM65 62 60 55 43 68 47 79 60 72Z"
          fill="#fff9e4"
        />
        <path stroke={coat} strokeWidth="4" d="M13 67 29 76M57 73l10-6" />
      </g>
    </svg>
  );
}
export function AvatarPicker({
  value,
  choose,
  host,
}: {
  host?: StageHost;
  value: Avatar | null;
  choose: (avatar: Avatar) => void;
}) {
  return (
    <div className="ft-entry">
      <div className="avatar-picker" role="group" aria-label="Chọn nhân vật">
        {(["male", "female"] as const).map((id) => (
          <button
            key={id}
            type="button"
            disabled={value === null}
            aria-pressed={value === id}
            onClick={() => choose(id)}
          >
            <Portrait tied={id === "female"} />
            {id === "male" ? "Nam" : "Nữ"}
          </button>
        ))}
      </div>
      <FittingButton
        avatar={value ?? "male"}
        disabled={!value}
        choose={choose}
        host={host}
        portrait={(id) => <Portrait tied={id === "female"} />}
      />
    </div>
  );
}
export function StartAvatar() {
  const [value, set] = useState<Avatar | null>(null);
  useEffect(() => {
    set(loadOptions().avatar);
  }, []);
  return (
    <div className="ov-avatar">
      <span>Nhân vật</span>
      <AvatarPicker
        value={value}
        choose={(avatar) => {
          saveOptions({ ...loadOptions(), avatar });
          set(avatar);
        }}
      />
    </div>
  );
}
