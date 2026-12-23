"use client";
import { piano, pianoIcon, pianoSeat } from "./piano-place";
import { chessSeat, table, rookIcon } from "./chess-place";
import { vistas } from "./island-paths";
import { grove } from "./grove";
import { elderRadius } from "./deck-bounds";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { rooms, siteName, zones, destinations } from "./zones";
import { hosts, meeting } from "./crew";
import { symbols } from "./landmarks";
import { restorePose } from "./position";
import Bearing from "./Bearing";
import { resolve, type Pose } from "./movement";
import {
  atlasButtons,
  atlasScale,
  constrain,
  focusOnMap,
  itinerary,
  magnify,
  origin,
  toAtlas,
  type Journey,
  type Destination,
  type Waypoint,
  pickDestination,
  type Site,
} from "./atlas";
import AtlasArt from "./AtlasArt";
import MapJournal, {
  Glyph as Icon,
  bookIcon,
  pen,
  compass,
} from "./MapJournal";
import { marksKey, loadMarks, stamps, type MapMark } from "./map-marks";
import "./atlas.css";

const Chart = memo(AtlasArt);
const tree = { x: grove.x, z: -elderRadius };
const stops = [tree, piano, table, ...vistas.map((trip) => trip.vista.anchor)];
const notes = {
  core: "Lõi tri thức nằm dưới giếng. Xuống kho, xoay vòng thẻ rồi chọn một bài để tay máy đưa ra.",
  lab: "Khảo sát quỹ đạo trong phòng thí nghiệm vật lý hoặc xem các dự án thực nghiệm.",
  desk: "Gặp người viết đứng sau các bài kỹ thuật, hoặc mở bàn viết để bắt đầu một bản thảo.",
  sky: "Từ mái vòm kính, khám phá các mối liên hệ giữa những chủ đề trong thư viện.",
  plaza:
    "Qua cầu tây bắc đến thư viện dưới vòm kính. Chọn một cuốn trên kệ xoay để đọc.",
};
type Props = {
  pose?: Pose;
  start: Site | Waypoint;
  close: (mode?: Journey, zone?: Destination) => void;
  tick: () => void;
  stop?: () => void;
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

export default function Atlas({
  pose: initialPose,
  start,
  close,
  tick,
  stop,
}: Props) {
  const [pose] = useState(() => initialPose ?? restorePose());
  const dialog = useRef<HTMLDialogElement>(null);
  const switchLayer = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(640);
  const [view, move] = useState(origin);
  const [site, select] = useState<Site>(
    typeof start === "string" ? start : "core",
  );
  const [marks, write] = useState(loadMarks);
  const [book, open] = useState<{ initial: Waypoint | null } | null>(null);
  const [picked, drop] = useState<Waypoint | null>(
    typeof start === "string" ? null : start,
  );
  const point = useMemo<Waypoint | null>(
    () =>
      picked?.mark
        ? (marks.find((m) => m.mark.key === picked.mark?.key) ?? {
            id: "pin",
            x: picked.x,
            z: picked.z,
          })
        : picked,
    [marks, picked],
  );
  const paper = useRef<HTMLDivElement>(null);
  const [saved, pin] = useState<Site[]>(savedPins);
  const chosen = point ?? zones.find((z) => z.id === site)!;
  const [unsaved, warn] = useState(false);
  const journal = useRef<HTMLButtonElement>(null);
  // A selected pin, its dismiss button or the journal's opener can
  // disappear on a change of selection. Keep the next keystroke inside
  // the chart even when the native dialog can't restore its old focus.
  useLayoutEffect(() => {
    const chart = dialog.current;
    if (!book && chart?.open && !chart.contains(document.activeElement))
      journal.current?.focus({ preventScroll: true });
  }, [book, chosen, marks]);
  function dismiss() {
    open(null);
  }
  function choose(target: Destination) {
    if (target.id === "pin") place(target);
    else change(target.id);
    move(origin);
    dismiss();
  }
  const person = point?.host;
  const diameter = size * view.zoom;
  const crewLayer = !!person;
  const { buttons, leaders } = useMemo(
    () =>
      atlasButtons(
        diameter,
        pose,
        crewLayer ? hosts : zones,
        crewLayer ? [] : stops,
      ),
    [diameter, pose, crewLayer],
  );
  const metre = (atlasScale * diameter) / 1000;
  const scale = metre < 2 ? 50 : metre < 5 ? 20 : metre < 10 ? 10 : 5;
  function keepFocus() {
    // A layer switch removes its pins. Native dialog key events must not
    // fall through to the walking world while focus is between buttons.
    if (document.activeElement?.closest(".at-pin"))
      switchLayer.current?.focus();
  }
  function layer() {
    if (person) change(site);
    else place(meeting(hosts[0]));
    move(person ? origin : focusOnMap({ x: 0, z: 5 }, 3.4, size));
  }
  const walk = useMemo(() => itinerary(pose, chosen), [pose, chosen]);
  const room = rooms[site];
  const contacts = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const angle = point
    ? ((Math.atan2(point.x - pose.x, pose.z - point.z) * 180) / Math.PI + 360) %
      360
    : 0;
  function change(id: Site) {
    if (point || id !== site) {
      if (person) keepFocus();
      drop(null);
      tick();
      select(id);
    }
  }
  function place(next: Waypoint) {
    if (Boolean(next.host) !== Boolean(person)) keepFocus();
    drop(next);
    tick();
  }
  function favorite() {
    const next = saved.includes(site)
      ? saved.filter((v) => v !== site)
      : [...saved, site];
    pin(next);
    tick();
    try {
      localStorage.setItem(pinKey, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  useEffect(() => {
    const modal = dialog.current!,
      viewport = area.current!;
    modal.showModal();
    // Do not show a focus rectangle around the first, unselected island.
    modal.focus({ preventScroll: true });
    function sync(e: StorageEvent) {
      if (e.key === marksKey || e.key === null) write(loadMarks());
      if (e.key === pinKey || e.key === null) pin(savedPins());
    }
    window.addEventListener("storage", sync);
    let width = modal.clientWidth;
    let height = modal.clientHeight;
    let diameter = 0;
    const resize = new ResizeObserver(() => {
      const next = Math.min(viewport.clientWidth, viewport.clientHeight) * 1.12;
      const screenChanged = width !== modal.clientWidth || height !== modal.clientHeight;
      // On a phone the information tray shares the viewport. Selecting a
      // pin may resize it. Preserve the zoom and the world point at centre.
      if (screenChanged) move(origin);
      else if (diameter && diameter !== next) {
        const ratio = next / diameter;
        move((v) => constrain({ zoom: v.zoom, x: v.x * ratio, y: v.y * ratio }, next));
      }
      width = modal.clientWidth;
      height = modal.clientHeight;
      diameter = next;
      setSize(next);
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
      window.removeEventListener("storage", sync);
      resize.disconnect();
      viewport.removeEventListener("wheel", wheel);
      modal.close();
    };
  }, []);
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    dragged.current = contacts.current.size > 0;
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
    move(focusOnMap(pose, view.zoom, size));
  }
  return (
    <dialog
      className="st-atlas"
      aria-label="Bản đồ trạm"
      aria-keyshortcuts="V G J X Shift+ArrowLeft Shift+ArrowRight Shift+ArrowDown Shift+ArrowUp"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (
          book ||
          e.metaKey ||
          e.altKey ||
          e.ctrlKey ||
          e.nativeEvent.isComposing
        )
          return;
        if (e.code === "KeyJ" || (stop && e.code === "KeyX")) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) {
            if (e.code === "KeyJ") open({ initial: null });
            else stop?.();
          }
          return;
        }
        if (e.code === "KeyM" || e.code === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          if (!e.repeat) close();
        } else if (e.code === "KeyV" && !point && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) close("ride", chosen);
        } else if (e.code === "KeyG") {
          e.preventDefault();
          if (!e.repeat) layer();
        } else if (e.key === "+" || e.key === "=") zoom(1.3);
        else if (e.key === "-") zoom(1 / 1.3);
        else if (e.code === "KeyF" && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          close("walk", chosen);
        } else if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          const delta = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
          if (e.shiftKey) {
            const { x, z } = point ?? pose;
            const next = { id: "pin" as const, x, z };
            if (e.key === "ArrowLeft" || e.key === "ArrowRight")
              next.x += delta;
            else next.z += delta;
            resolve(next);
            place(next);
            move(origin);
            return;
          }
          if (person) {
            place(
              meeting(
                hosts[
                  (hosts.indexOf(person) + hosts.length + delta) % hosts.length
                ],
              ),
            );
            move(focusOnMap({ x: 0, z: 5 }, 3.4, size));
            return;
          }
          change(
            destinations[
              (destinations.indexOf(site) + destinations.length + delta) %
                destinations.length
            ],
          );
          move(origin);
        }
      }}
    >
      <div className="at-stage">
        <div
          className="at-field"
          ref={area}
          onClick={(e) => {
            if (
              dragged.current ||
              (e.target as Element).closest("button") ||
              !paper.current
            )
              return;
            const rect = paper.current.getBoundingClientRect();
            const pick = pickDestination(
              e.clientX - rect.x,
              e.clientY - rect.y,
              rect.width,
            );
            if (!pick) return;
            if (pick.id === "pin") place(pick);
            else change(pick.id);
          }}
          onPointerDown={begin}
          onPointerMove={pan}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        >
          <div
            className="at-paper"
            data-labels={
              diameter < 400 ? "none" : diameter < 670 ? "stack" : "side"
            }
            ref={paper}
            style={{
              width: diameter,
              height: diameter,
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
                stroke="#091a28"
                opacity=".84"
                strokeWidth="5"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={coords}
                fill="none"
                stroke="var(--hud-accent)"
                strokeWidth="3"
                strokeDasharray="5 6"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {leaders && (
              <svg className="at-leaders" aria-hidden="true">
                <path d={leaders} stroke="#0c1b29" strokeWidth="3" />
                <path
                  d={leaders}
                  stroke="var(--hud-text)"
                  strokeWidth="1.25"
                />
              </svg>
            )}
            {!person &&
              marks.map((m) => (
                <button
                  type="button"
                  className="at-note"
                  style={where(m)}
                  aria-label={"Chọn mốc " + m.mark.name}
                  key={m.mark.key}
                  title={m.mark.name}
                  aria-pressed={point?.mark?.key === m.mark.key}
                  onClick={(e) => {
                    if (!dragged.current || !e.detail) place(m);
                  }}
                >
                  <i style={{ background: stamps[m.mark.stamp].color }}>
                    <Icon d={stamps[m.mark.stamp].path} />
                  </i>
                  <svg
                    viewBox="-25 -25 50 50"
                    className="at-facing"
                    style={{ transform: "rotate(" + m.mark.bearing + "deg)" }}
                    aria-hidden="true"
                  >
                    <path
                      d="M0-28 7-16 0-19 -7-16Z"
                      fill="#e76c27"
                      stroke="#fffbe4"
                      strokeWidth="1.5"
                    />
                  </svg>
                </button>
              ))}
            {person
              ? hosts.map((h) => (
                  <button
                    type="button"
                    key={h.id}
                    className="at-pin at-person"
                    style={buttons.get(h)}
                    data-side={h.x < 0 ? "left" : "right"}
                    aria-pressed={h === person}
                    aria-label={h.name + " · " + h.role}
                    onClick={(e) => {
                      if (!dragged.current || !e.detail) place(meeting(h));
                    }}
                  >
                    <i>
                      <Icon d={h.icon} />
                    </i>
                    <span>{h.name}</span>
                  </button>
                ))
              : zones.map((z) => (
                  <button
                    type="button"
                    key={z.id}
                    className="at-pin"
                    style={buttons.get(z)}
                    data-side={z.x < 0 ? "left" : z.x > 0 ? "right" : "center"}
                    data-row={z.z < 0 ? "north" : "south"}
                    aria-pressed={!point && site === z.id}
                    aria-label={siteName(z.id)}
                    onClick={(e) => {
                      if (!dragged.current || !e.detail) change(z.id);
                    }}
                  >
                    <i>
                      <Icon d={symbols[z.id]} />
                    </i>
                    {saved.includes(z.id) && (
                      <b aria-label="Đã ghim">
                        <Icon d="M6 3h12v18l-6-4-6 4z" />
                      </b>
                    )}
                    <span>{siteName(z.id)}</span>
                  </button>
                ))}
            {!person &&
              vistas.map((trip) => (
                <button
                  key={trip.vista.name}
                  type="button"
                  className="at-spot at-vista"
                  style={buttons.get(trip.vista.anchor)}
                  title={trip.vista.name}
                  aria-label={trip.vista.name}
                  aria-pressed={point?.vista?.name === trip.vista.name}
                  onClick={(e) => {
                    if (!dragged.current || !e.detail) place(trip);
                  }}
                >
                  <Icon d={trip.vista.icon} />
                </button>
              ))}
            {point && !person && !point.mark && !point.vista && (
              <span
                className="at-waypoint"
                style={where(point)}
                aria-hidden="true"
              >
                <svg width="36" height="45" viewBox="0 0 36 45" fill="none">
                  <ellipse
                    cx="18"
                    cy="40"
                    rx="10"
                    ry="3.5"
                    fill="#ffeba9"
                    stroke="#153743"
                    strokeWidth="2"
                  />
                  <path
                    d="M18 40C14 32 3 24 3 16a15 15 0 1130 0c0 8-11 16-15 24Z"
                    fill="#102f3d"
                    stroke="#fff1c6"
                    strokeWidth="2"
                  />
                  <path
                    d="m18 6 8 10-8 10-8-10Z"
                    fill="#ff862a"
                    stroke="#ffdd94"
                    strokeWidth="1.5"
                  />
                  <path d="m18 10 4 6-4-1-4 1Z" fill="#fff8cd" />
                </svg>
              </span>
            )}
            <span
              className="at-you"
              title="Vị trí của bạn"
              style={{
                ...where(pose),
                transform: "translate(-50%,-50%) rotate(" + -pose.yaw + "rad)",
              }}
            />
            {!person && (
              <button
                className="at-spot at-piano"
                style={buttons.get(piano)}
                title="Đàn dương cầm"
                aria-label="Đàn dương cầm"
                aria-pressed={!!point?.piano}
                onClick={(e) => {
                  if (!dragged.current || !e.detail) place(pianoSeat);
                }}
              >
                <Icon d={pianoIcon} />
              </button>
            )}
            {!person && (
              <button
                className="at-spot at-chess"
                style={buttons.get(table)}
                title="Bàn cờ phù thủy"
                aria-label="Bàn cờ phù thủy"
                aria-pressed={!!point?.chess}
                onClick={(e) => {
                  if (!dragged.current || !e.detail) place(chessSeat);
                }}
              >
                <Icon d={rookIcon} />
              </button>
            )}
            {!person && (
              <button
                className="at-spot at-grove"
                style={buttons.get(tree)}
                title="Cây cổ thụ"
                aria-label="Cây cổ thụ"
                aria-pressed={!!point?.grove}
                onClick={(e) => {
                  if (!dragged.current || !e.detail) place(grove);
                }}
              >
                <Icon d="M12 21v-9m0 5-4-4m4 2 4-5M4 14a4 4 0 0 1 1-7 7 7 0 0 1 14 0 4 4 0 0 1 0 8M8 21h8" />
              </button>
            )}
          </div>
        </div>
        <header className="at-title">
          <strong>Bản đồ trạm</strong>
          {stop ? (
            <button
              type="button"
              aria-keyshortcuts="X"
              className="at-stop"
              onClick={stop}
            >
              <i />
              Dừng dẫn đường <kbd>X</kbd>
            </button>
          ) : (
            <small>
              {person
                ? "Chọn một người để hỏi về bài viết"
                : "Chạm vào lối đi để đặt mốc"}
            </small>
          )}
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
            <Icon d="M5 12h14M12 5v14" />
          </button>
          <button
            aria-label="Thu nhỏ"
            onClick={() => zoom(1 / 1.3)}
            disabled={view.zoom <= 1}
          >
            <Icon d="M5 12h14" />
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
        <button
          type="button"
          ref={journal}
          className="at-journal"
          aria-keyshortcuts="J"
          aria-haspopup="dialog"
          aria-label="Sổ mốc"
          onClick={() => open({ initial: null })}
        >
          <Icon d={bookIcon} /> <span>Sổ mốc</span> <kbd>J</kbd>
        </button>
        <button
          type="button"
          aria-label={person ? "Địa điểm" : "Gặp gỡ"}
          ref={switchLayer}
          className="at-layer"
          aria-pressed={!!person}
          aria-keyshortcuts="G"
          onClick={layer}
        >
          <Icon
            d={
              person
                ? "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"
                : "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 6 0 0 1 16 0v2z"
            }
          />
          <span>{person ? "Địa điểm" : "Gặp gỡ"}</span>
          <kbd>G</kbd>
        </button>
        <div className="at-legend">
          <span className="at-scale" style={{ width: metre * scale }}>
            {scale} m
          </span>
          <i /> Bạn đang ở đây
        </div>
      </div>
      <aside className="at-info">
        {person ? (
          <div
            className="at-preview at-host-art"
            style={{ color: person.color }}
          >
            <Icon d={person.icon} />
          </div>
        ) : point ? (
          <div className="at-preview at-bearing">
            <Bearing angle={angle} />
          </div>
        ) : (
          <div
            className="at-preview"
            style={{
              backgroundImage: "url(/station/" + room.art + "-900.webp)",
            }}
          />
        )}
        <div className="at-text">
          <div className="at-meta">
            {person ? (
              <span>{person.role.toLocaleUpperCase("vi")}</span>
            ) : point ? (
              <>
                <span>
                  {point.mark ? "ĐẾN MỐC" : "HƯỚNG"} &nbsp;{" "}
                  {String(Math.round(angle) % 360).padStart(3, "0")}°
                </span>
                {!point.chess &&
                  !point.piano &&
                  !point.grove &&
                  !point.site &&
                  !point.vista && (
                    <button
                      className="at-keep"
                      aria-haspopup="dialog"
                      aria-label={point.mark ? "Sửa mốc" : "Lưu mốc"}
                      title={point.mark ? "Sửa mốc" : "Lưu mốc"}
                      type="button"
                      onClick={() => open({ initial: point })}
                    >
                      <Icon d={point.mark ? pen : bookIcon} />
                      <b>{point.mark ? "Sửa" : "Lưu"}</b>
                    </button>
                  )}
                <button
                  className="at-fave"
                  aria-label={point.mark ? "Bỏ chọn mốc" : "Xóa mốc"}
                  onClick={() => change(site)}
                >
                  <Icon d="m6 6 12 12M6 18 18 6" />
                </button>
              </>
            ) : (
              <>
                <span>ĐIỂM ĐẾN &nbsp; 0{destinations.indexOf(site) + 1}</span>
                <button
                  className="at-fave"
                  aria-label={
                    saved.includes(site) ? "Bỏ ghim" : "Ghim địa điểm"
                  }
                  aria-pressed={saved.includes(site)}
                  onClick={favorite}
                >
                  <Icon d="M6 3h12v18l-6-4-6 4z" />
                </button>
              </>
            )}
          </div>
          <h2 aria-live="polite">
            {person ? (
              <>
                {person.name}
                <small> · {person.role}</small>
              </>
            ) : point ? (
              point.vista ? (
                point.vista.name
              ) : point.piano ? (
                "Đàn dương cầm"
              ) : point.chess ? (
                "Bàn cờ phù thủy"
              ) : point.grove ? (
                "Cây cổ thụ"
              ) : point.site ? (
                siteName(point.site)
              ) : (
                (point.mark?.name ?? "Mốc tự đặt")
              )
            ) : (
              siteName(site)
            )}
          </h2>
          <p>
            {person
              ? person.note
              : point?.vista
                ? point.vista.note
                : point?.piano
                  ? "Sân khấu phía đông nam. Bấm F để ngồi vào đàn và chọn một bản nhạc."
                  : point?.chess
                    ? "Chọn màu quân và đấu với Stockfish ở góc tây nam quảng trường. Mỗi bên có một ván riêng."
                    : point?.grove
                      ? "Hái một chiếc lá dưới tán cây phía bắc. Mỗi lá gợi ý một bài viết trong trạm."
                      : point?.mark
                        ? stamps[point.mark.stamp].name +
                          " · Hướng nhìn khi đến " +
                          compass(point.mark.bearing)
                        : point
                          ? "Chọn một chỗ khác trên lối đi hoặc giữ Shift và nhấn phím mũi tên để dịch mốc từng mét."
                          : notes[site]}
          </p>
          {unsaved && !point && (
            <small role="status">
              Không lưu được ghim trên trình duyệt này.
            </small>
          )}
          <div className="at-distance">
            <Icon d="M4 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4M6 19h9a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h8m-1-3 4 3-4 3" />{" "}
            {walk.length < 0.3
              ? "Bạn đang ở đây"
              : Math.ceil(walk.length) + " m theo lối đi"}
          </div>
        </div>
        <div className="at-go">
          {!point && (
            <button
              className="at-ride"
              type="button"
              onClick={() => close("ride", chosen)}
              aria-label={"Ngắm " + siteName(site) + " từ tàu trên mây"}
              title="Tàu trên mây (V)"
              aria-keyshortcuts="V"
            >
              <Icon d="M5 16V6q0-3 7-3t7 3v10q0 2-2 2H7q-2 0-2-2z M5 11h14M6 6h12m-10 8h1m6 0h1m-7 4-4 4m10-4 4 4M8 21h8" />
              <span>
                Tàu<span> trên mây</span>
              </span>
              <kbd>V</kbd>
            </button>
          )}
          <button className="at-guide" onClick={() => close("walk", chosen)}>
            <kbd>F</kbd> Dẫn đường
          </button>
          <button className="at-jump" onClick={() => close("jump", chosen)}>
            <Icon d="M12 2 6 11l6 6 6-6z M4 16l8 6 8-6" /> Dịch chuyển
          </button>
        </div>
      </aside>
      {book && (
        <MapJournal
          pose={pose}
          marks={marks}
          initial={book.initial}
          saved={saved}
          close={dismiss}
          choose={choose}
          change={write}
        />
      )}
      <button
        className="at-close"
        aria-label="Đóng bản đồ"
        title="Đóng (M / Esc)"
        onClick={() => close()}
      >
        <Icon d="M5 5l14 14M5 19 19 5" />
      </button>
    </dialog>
  );
}
