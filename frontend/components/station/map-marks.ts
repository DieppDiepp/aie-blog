import { groveEdge } from "./island-paths";
import { dock } from "./archipelago";
import { perimeter } from "./deck-bounds";
import { obstacles as zones } from "./chess-place";
import type { Position } from "./movement";

export const marksKey = "aie.atlas.marks.v1";
export const maxMarks = 12;
export const stamps = [
  {
    name: "Khám phá",
    color: "#ad471e",
    path: "M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6zM19 2v4M17 4h4",
  },
  {
    name: "Góc ảnh",
    color: "#235b81",
    path: "M3 6h5l2-3h4l2 3h5v14H3z M16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0M18 9h.5",
  },
  {
    name: "Vườn cây",
    color: "#156658",
    path: "M3 21l13-13M6 17Q4 4 21 3q1 17-15 14ZM10 14v-4M14 11h4",
  },
  {
    name: "Góc đọc",
    color: "#75476c",
    path: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1M12 6v14",
  },
] as const;
export type Mark = {
  key: string;
  name: string;
  stamp: number;
  bearing: number;
};
export type MapMark = Position & { id: "pin"; mark: Mark };
export function bearingFor(yaw: number) {
  return ((Math.round((-yaw * 180) / Math.PI) % 360) + 360) % 360;
}
export function markTitle(value: string) {
  return value
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

// Treat storage as external input. Reconstruct the waypoint from permitted
// fields only, never pass stored host/site flags or arbitrary poses to World.
function validMark(value: unknown): MapMark | null {
  if (!value || typeof value !== "object") return null;
  const { x, z, mark } = value as MapMark;
  if (
    !mark ||
    typeof mark !== "object" ||
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    Math.hypot(x, z) > perimeter + 1e-7 ||
    zones.some((s) => Math.hypot(x - s.x, z - s.z) < s.radius - 1e-7)
  )
    return null;
  const { key, name, stamp, bearing } = mark;
  if (
    typeof key !== "string" ||
    !/^[a-z0-9-]{1,64}$/.test(key) ||
    typeof name !== "string" ||
    name.length > 30 ||
    !markTitle(name) ||
    !Number.isInteger(stamp) ||
    stamp < 0 ||
    stamp >= stamps.length ||
    !Number.isInteger(bearing) ||
    bearing < 0 ||
    bearing >= 360
  )
    return null;
  const restored = { x, z };
  dock(restored);
  groveEdge(restored);
  return {
    id: "pin",
    ...restored,
    mark: { key, name: markTitle(name), stamp, bearing },
  };
}
function read() {
  const data = localStorage.getItem(marksKey);
  let raw: unknown;
  try {
    raw = data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const marks: MapMark[] = [];
  for (const item of raw) {
    const next = validMark(item);
    if (next && !marks.some((m) => m.mark.key === next.mark.key))
      marks.push(next);
    if (marks.length >= maxMarks) break;
  }
  return marks;
}
export function loadMarks() {
  try {
    return read();
  } catch {
    return [];
  }
}
type Result = { ok: true; marks: MapMark[] } | { ok: false; message: string };
export function updateMarks(
  before: MapMark | null,
  after: MapMark | null,
): Result {
  try {
    // Merge unrelated changes from other tabs. Don't resurrect a deleted
    // entry, or overwrite a newer edit while a dialog was open.
    const list = read();
    const index = list.findIndex(
      (m) => m.mark.key === (before ?? after)?.mark.key,
    );
    if (
      before
        ? index < 0 ||
          JSON.stringify(list[index]) !== JSON.stringify(validMark(before))
        : index >= 0
    )
      return {
        ok: false,
        message: "Mốc đã thay đổi ở thẻ khác. Hãy mở lại sổ.",
      };
    if (after) {
      const item = validMark(after);
      if (!item || (before && before.mark.key !== item.mark.key))
        return { ok: false, message: "Hãy kiểm tra tên và vị trí mốc." };
      if (before) list[index] = item;
      else if (list.length >= maxMarks)
        return {
          ok: false,
          message: "Sổ đã đầy. Hãy xóa một mốc để lưu thêm.",
        };
      else list.unshift(item);
    } else if (before) list.splice(index, 1);
    localStorage.setItem(marksKey, JSON.stringify(list));
    return { ok: true, marks: list };
  } catch {
    return {
      ok: false,
      message: "Không thể ghi vào bộ nhớ trình duyệt. Mốc chưa được cập nhật.",
    };
  }
}
