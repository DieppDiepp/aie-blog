"use client";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { rooms, zones } from "./zones";
import type { Pose } from "./movement";
import {
  constrain,
  itinerary,
  magnify,
  origin,
  toAtlas,
  type Landmark,
  type Site,
} from "./atlas";
import AtlasArt from "./AtlasArt";
import "./atlas.css";

const Chart = memo(AtlasArt);
const notes = {
  core: "Cỗ máy lưu trữ giữa trạm. Chọn một bài và xem tay máy đưa thẻ kiến thức ra khỏi kho.",
  lab: "Khảo sát quỹ đạo trong phòng thí nghiệm vật lý hoặc xem các dự án thực nghiệm.",
  desk: "Gặp người viết đứng sau các bài kỹ thuật, hoặc mở bàn viết để bắt đầu một bản thảo.",
  sky: "Từ mái vòm kính, khám phá các mối liên hệ giữa những chủ đề trong thư viện.",
  plaza: "Ghé khu vườn trên mây và tìm đường vào thư viện của trạm.",
};
const symbols = {
  core: "M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  lab: "M9 3h6 M10 3v7L4 20h16l-6-10V3 M8 14h8",
  sky: "M2 8l15-5 3 8-15 4z M17 2l4 10 M12 13l-5 8 M12 13l5 8",
  desk: "M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4 M4 21h16",
  plaza: "M12 21V10 M12 16Q3 16 3 5q9 1 9 8 M12 15Q12 4 21 3q0 11-9 12",
};
function Icon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

export type Journey = "walk" | "jump";
type Props = {
  pose: Pose;
  start: Site;
  close: (mode?: Journey, zone?: Landmark) => void;
  tick: () => void;
};
const pinKey = "aie.atlas.saved";
function savedPins(): Site[] {
  try {
    const stored = JSON.parse(localStorage.getItem(pinKey) ?? "[]");
    return Array.isArray(stored)
      ? zones.filter((z) => stored.includes(z.id)).map((z) => z.id)
      : [];
  } catch {
    return [];
  }
}

export default function Atlas({ pose, start, close, tick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(640);
  const [view, move] = useState(origin);
  const [site, select] = useState(start);
  const [saved, pin] = useState<Site[]>(savedPins);
  const chosen = zones.find((z) => z.id === site)!;
  const walk = useMemo(() => itinerary(pose, chosen), [pose, chosen]);
  const room = rooms[site];
  const contacts = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  function change(id: Site) {
    if (id !== site) {
      tick();
      select(id);
    }
  }
  function favorite() {
    const next = saved.includes(site)
      ? saved.filter((v) => v !== site)
      : [...saved, site];
    pin(next);
    tick();
    try {
      localStorage.setItem(pinKey, JSON.stringify(next));
    } catch {}
  }
  useEffect(() => {
    const modal = dialog.current!,
      viewport = area.current!;
    modal.showModal();
    const resize = new ResizeObserver(() => {
      setSize(Math.min(viewport.clientWidth, viewport.clientHeight) * 1.12);
      move(origin);
    });
    resize.observe(viewport);
    function wheel(e: WheelEvent) {
      if (e.ctrlKey) return;
      e.preventDefault();
      const b = viewport.getBoundingClientRect();
      move((v) =>
        magnify(
          v,
          Math.exp(-e.deltaY * 0.0018),
          e.clientX - b.x - b.width / 2,
          e.clientY - b.y - b.height / 2,
          Math.min(b.width, b.height) * 1.12,
        ),
      );
    }
    viewport.addEventListener("wheel", wheel, { passive: false });
    return () => {
      resize.disconnect();
      viewport.removeEventListener("wheel", wheel);
      modal.close();
    };
  }, []);
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if (!contacts.current.size) dragged.current = false;
    contacts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.target as Element).setPointerCapture(e.pointerId);
  }
  function pan(e: PointerEvent<HTMLDivElement>) {
    const touch = contacts.current,
      old = touch.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old.x,
      dy = e.clientY - old.y;
    if (!dragged.current && Math.hypot(dx, dy) < 4) return;
    dragged.current = true;
    const second = [...touch.entries()].find(([id]) => id !== e.pointerId)?.[1];
    if (second) {
      const b = e.currentTarget.getBoundingClientRect();
      const factor =
        Math.hypot(e.clientX - second.x, e.clientY - second.y) /
        Math.max(1, Math.hypot(old.x - second.x, old.y - second.y));
      move((v) =>
        magnify(
          v,
          factor,
          second.x - b.x - b.width / 2,
          second.y - b.y - b.height / 2,
          size,
        ),
      );
    } else move((v) => constrain({ ...v, x: v.x + dx, y: v.y + dy }, size));
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    contacts.current.delete(e.pointerId);
  }
  const zoom = (factor: number) => move((v) => magnify(v, factor, 0, 0, size));
  const coords = walk.points
    .map((p) => toAtlas(p.x) + "," + toAtlas(p.z))
    .join(" ");
  const where = (p: { x: number; z: number }) => ({
    left: toAtlas(p.x) / 10 + "%",
    top: toAtlas(p.z) / 10 + "%",
  });
  function focusHere() {
    const scale = Math.max(view.zoom, 1.5);
    move(
      constrain(
        {
          zoom: scale,
          x: -pose.x * 0.017 * size * scale,
          y: -pose.z * 0.017 * size * scale,
        },
        size,
      ),
    );
  }
  return (
    <dialog
      className="st-atlas"
      aria-label="Bản đồ trạm"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.metaKey || e.altKey || e.ctrlKey) return;
        if (e.code === "KeyM" || e.code === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          if (!e.repeat) close();
        } else if (e.key === "+" || e.key === "=") zoom(1.3);
        else if (e.key === "-") zoom(1 / 1.3);
        else if (e.code === "KeyF" && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          close("walk", chosen);
        } else if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          const delta = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
          change(
            zones[(zones.indexOf(chosen) + zones.length + delta) % zones.length]
              .id,
          );
          move(origin);
        }
      }}
    >
      <div className="at-stage">
        <div
          className="at-field"
          ref={area}
          onPointerDown={begin}
          onPointerMove={pan}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        >
          <div
            className="at-paper"
            style={{
              width: size * view.zoom,
              height: size * view.zoom,
              transform:
                "translate(-50%,-50%) translate(" +
                view.x +
                "px," +
                view.y +
                "px)",
            }}
          >
            <div className="at-art">
              <Chart />
            </div>
            <svg
              className="at-route"
              viewBox="0 0 1000 1000"
              aria-hidden="true"
            >
              <polyline
                points={coords}
                fill="none"
                stroke="#163e49"
                opacity=".84"
                strokeWidth="5"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={coords}
                fill="none"
                stroke="#ffdc80"
                strokeWidth="3"
                strokeDasharray="5 6"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {zones.map((z) => (
              <button
                type="button"
                key={z.id}
                className="at-pin"
                style={where(z)}
                aria-pressed={site === z.id}
                aria-label={rooms[z.id].name}
                onClick={(e) => {
                  if (!dragged.current || !e.detail) change(z.id);
                }}
              >
                <i>
                  <Icon d={symbols[z.id]} />
                </i>
                {saved.includes(z.id) && <b aria-label="Đã ghim">★</b>}
                <span>{rooms[z.id].name}</span>
              </button>
            ))}
            <span
              className="at-you"
              title="Vị trí của bạn"
              style={{
                ...where(pose),
                transform: "translate(-50%,-50%) rotate(" + -pose.yaw + "rad)",
              }}
            />
          </div>
        </div>
        <header className="at-title">
          <strong>Bản đồ trạm</strong>
          <span>AIE &nbsp; / &nbsp; 01</span>
        </header>
        <div className="at-north" aria-hidden="true">
          B<i />
        </div>
        <div className="at-zoom">
          <button
            aria-label="Phóng to"
            onClick={() => zoom(1.3)}
            disabled={view.zoom >= 3.4}
          >
            +
          </button>
          <button
            aria-label="Thu nhỏ"
            onClick={() => zoom(1 / 1.3)}
            disabled={view.zoom <= 1}
          >
            −
          </button>
          <button
            aria-label="Về vị trí của bạn"
            title="Vị trí của bạn"
            onClick={focusHere}
          >
            <Icon d="M12 2v4m0 12v4M2 12h4m12 0h4 M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16 M12 11v2" />
          </button>
          <button
            aria-label="Xem toàn bản đồ"
            title="Xem toàn bản đồ"
            onClick={() => move(origin)}
          >
            <Icon d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6" />
          </button>
        </div>
        <div className="at-legend">
          <i /> Bạn đang ở đây
        </div>
      </div>
      <aside className="at-info">
        <div
          className="at-preview"
          style={{ backgroundImage: "url(/station/" + room.art + "-900.webp)" }}
        />
        <div className="at-text">
          <div className="at-meta">
            <span>ĐIỂM ĐẾN &nbsp; 0{zones.indexOf(chosen) + 1}</span>
            <button
              className="at-fave"
              aria-label={saved.includes(site) ? "Bỏ ghim" : "Ghim địa điểm"}
              aria-pressed={saved.includes(site)}
              onClick={favorite}
            >
              <Icon d="M6 3h12v18l-6-4-6 4z" />
            </button>
          </div>
          <h2 aria-live="polite">{room.name}</h2>
          <p>{notes[site]}</p>
          <div className="at-distance">
            <Icon d="M4 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4M6 19h9a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h8m-1-3 4 3-4 3" />{" "}
            {walk.length < 0.3
              ? "Bạn đang ở đây"
              : Math.ceil(walk.length) + " m theo lối đi"}
          </div>
        </div>
        <div className="at-go">
          <button className="at-guide" onClick={() => close("walk", chosen)}>
            <kbd>F</kbd> Dẫn đường
          </button>
          <button className="at-jump" onClick={() => close("jump", chosen)}>
            <Icon d="M12 2 6 11l6 6 6-6z M4 16l8 6 8-6" /> Dịch chuyển
          </button>
        </div>
      </aside>
      <button
        className="at-close"
        aria-label="Đóng bản đồ"
        title="Đóng (M / Esc)"
        onClick={() => close()}
      >
        ×
      </button>
    </dialog>
  );
}
