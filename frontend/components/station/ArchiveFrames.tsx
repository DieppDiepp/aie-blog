import { duration } from "./extraction";
import "./archive-frames.css";

export const shots = [
  {
    name: "Toàn cảnh",
    time: 0,
    icon: "M7 3h10M5 6h14v3H5zM5 11h14v3H5zM6 16h12l-2 3H8zM11 21h2",
  },
  {
    name: "Kéo khay",
    time: 1740,
    icon: "M3 17V4h10v5M6 7v10M10 12h10v7H10zM4 20l5-4M7 22l4-3M17 5l4 4m0-4v4h-4",
  },
  {
    name: "Mở cánh",
    time: 2470,
    icon: "M8 5h8v14H8zM8 6 3 3v17l5-2M16 6l5-3v17l-5-2",
  },
  {
    name: "Thẻ bài",
    time: duration,
    icon: "M5 3h12l2 2v16H5zM9 8h6M9 12h6M9 16h3",
  },
] as const;

export function ArchiveFrames({
  time,
  seek,
  pending,
}: {
  time: number;
  seek: (ms: number) => void;
  pending: boolean;
}) {
  const seconds = (time / 1000).toFixed(2).replace(".", ",");
  return (
    <div
      className="ph-film"
      role="group"
      aria-label="Khoảnh khắc trích xuất"
      inert={pending}
    >
      <div>
        {shots.map(({ name, icon, time: at }, i) => (
          <button
            type="button"
            key={at}
            aria-label={name}
            title={name + " (" + (i + 1) + ")"}
            aria-keyshortcuts={String(i + 1)}
            aria-pressed={at === time}
            onClick={() => seek(at)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={icon} />
            </svg>
            <span>{name}</span>
            <kbd aria-hidden="true">{i + 1}</kbd>
          </button>
        ))}
      </div>
      <label>
        <input
          type="range"
          aria-label="Thời điểm chụp"
          aria-valuetext={seconds + " giây"}
          min={0}
          max={duration}
          step={10}
          value={time}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
        <output>{seconds} s</output>
      </label>
    </div>
  );
}
