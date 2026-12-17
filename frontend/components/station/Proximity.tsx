import type { Host } from "./crew";
import { symbols } from "./landmarks";
import { rooms, type Room } from "./zones";
import type { Destination } from "./atlas";

export type Target = Room | Host | "grove";
export const actions = {
  core: ["Chọn bài viết", "Mở kho 3D", "#machine"],
  desk: ["Vào phòng tác giả", "Viết bài", "/studio"],
  lab: ["Vào phòng thí nghiệm", "Xem dự án", "/projects"],
  sky: ["Vào đài quan sát", "Bản đồ tri thức", "/graph"],
  plaza: ["Vào quảng trường", "Mở thư viện", "/blog"],
} as const;

export function routeLabel(to: Destination) {
  if (to.id !== "pin") return rooms[to.id].name;
  if (to.host) return "Gặp " + to.host.name;
  if (to.grove) return "Cây cổ thụ";
  if (to.site) return rooms[to.site].name;
  return to.mark?.name ?? "Mốc tự đặt";
}
const books = "M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3z M12 6v15";
const box = "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5";
const chat =
  "M5 4h14q3 0 3 3v8q0 3-3 3h-6l-6 4v-4H5q-3 0-3-3V7q0-3 3-3zM7 11h.5m4 0h.5m4 0h.5";
const focus = "M3 6h5l2-3h4l2 3h5v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0";
const leaf = "M3 22 17 7 M6 18Q1 5 21 2q1 18-15 16M10 14v-4m2 2h5";
const nodes = "M6 6h12M4 4h4v4H4zm12 0h4v4h-4zM10 16h4v4h-4zM6 8l5 8m7-8-5 8";
const icons = {
  core: [books, box],
  grove: [leaf, focus],
  desk: ["M3 21h18M6 21V3h12v18M14 13h1", symbols.desk],
  lab: [symbols.lab, box],
  sky: [symbols.sky, nodes],
  plaza: [symbols.plaza, books],
};

function choices(target: Exclude<Target, "home">) {
  if (typeof target !== "string")
    return {
      title: target.name + " · " + target.role,
      labels: ["Trò chuyện", target.action],
      icons: [chat, symbols[target.room]],
    };
  if (target === "grove")
    return {
      title: "Cây cổ thụ",
      labels: ["Hái một lá", "Chụp ảnh"],
      icons: icons.grove,
    };
  return {
    title: rooms[target].name,
    labels: actions[target],
    icons: icons[target],
  };
}

export default function Proximity({
  target,
  choice,
  activate,
}: {
  target: Target;
  choice: number;
  activate: (target: Target, option: number) => void;
}) {
  if (target === "home") return null;
  const options = choices(target);
  return (
    <section
      key={options.title}
      className="st-interact"
      aria-label={options.title}
      aria-live="polite"
    >
      <div>
        <strong>{options.title}</strong>
        <small>Q / Cuộn để chọn</small>
      </div>
      {[0, 1].map((option) => (
        <button
          key={option}
          aria-pressed={choice === option}
          onClick={() => activate(target, option)}
        >
          <kbd>{choice === option ? "F" : ""}</kbd>
          <svg
            className="st-choice"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d={options.icons[option]} />
          </svg>
          {options.labels[option]}
          <svg
            width="18"
            height="18"
            className="st-next"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="m7 4 6 6-6 6" />
          </svg>
        </button>
      ))}
    </section>
  );
}
