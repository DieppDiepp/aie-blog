import { useLayoutEffect, useRef, useState } from "react";
import { siteName, zones } from "./zones";
import { symbols } from "./landmarks";
import {
  itinerary,
  landing,
  type Destination,
  type Site,
  type Waypoint,
} from "./atlas";
import type { Pose } from "./movement";
import {
  bearingFor,
  markTitle,
  stamps,
  maxMarks,
  updateMarks,
  type MapMark,
} from "./map-marks";
import "./map-journal.css";

export function Glyph({ d }: { d: string }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
export const bookIcon =
  "M5 3h14v18H5q-2 0-2-2V5q0-2 2-2ZM7 3v18M13 7l1.5 3.5L18 12l-3.5 1.5L13 17l-1.5-3.5L8 12l3.5-1.5Z";
export const pen = "m4 16 12-12 4 4L8 20l-5 1 1-5ZM13 7l4 4M14 20h7";
const rose = "M12 2 4 21l8-4 8 4ZM12 2v15";
export function compass(degrees: number) {
  const cardinal = ["B", "ĐB", "Đ", "ĐN", "N", "TN", "T", "TB"][
    Math.round(degrees / 45) % 8
  ];
  return String(degrees).padStart(3, "0") + "° " + cardinal;
}

function Compass({ bearing }: { bearing: number }) {
  return (
    <svg className="mj-rose" viewBox="-64 -64 128 128" aria-hidden="true">
      <g fill="none" stroke="currentColor">
        <circle r="61" strokeWidth=".65" />
        <circle r="55" strokeWidth="5" strokeDasharray="1 4.76" />
        <circle r="48" strokeWidth="1.2" />
        <circle r="33" strokeWidth=".6" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <path
            key={angle}
            transform={"rotate(" + angle + ")"}
            d="M0-61V-49M-4-42 0-48 4-42M0-38V-10"
            strokeWidth=".9"
          />
        ))}
      </g>
      <g transform={"rotate(" + bearing + ")"}>
        <path
          d="M0-43 10 0 0 43 -10 0Z"
          stroke="#fff4cf"
          strokeWidth="2"
          fill="#fce4a1"
        />
        <path d="M0-42 9 0H-9Z" fill="#ff7129" />
        <path d="M0-42 -9 0 0 42Z" fill="#122e42" opacity=".38" />
        <circle r="7" fill="#14334a" stroke="#ffce83" strokeWidth="2" />
        <circle r="2.5" fill="#fff3c8" />
      </g>
    </svg>
  );
}

type Props = {
  pose: Pose;
  initial: Waypoint | null;
  marks: MapMark[];
  saved: Site[];
  close: () => void;
  choose: (target: Destination) => void;
  change: (marks: MapMark[]) => void;
};
function draft(point: Waypoint, bearing: number, number: number) {
  return {
    id: "pin" as const,
    x: point.x,
    z: point.z,
    mark: point.mark ?? {
      key:
        Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9),
      name: "Mốc " + String(number).padStart(2, "0"),
      stamp: 0,
      bearing,
    },
  };
}
export default function MapJournal({
  pose,
  initial,
  close,
  marks,
  choose,
  saved,
  change,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const [error, report] = useState("");
  const [removing, remove] = useState(false);
  const [value, set] = useState<MapMark | null>(() =>
    initial
      ? draft(initial, bearingFor(landing(initial).yaw), marks.length + 1)
      : null,
  );
  const [original, edit] = useState<MapMark | null>(() =>
    initial?.mark ? { ...initial, mark: initial.mark } : null,
  );
  const angle = value?.mark.bearing ?? bearingFor(pose.yaw);
  useLayoutEffect(() => {
    const root = dialog.current!;
    root.showModal();
    return () => root.close();
  }, []);
  useLayoutEffect(() => {
    if (value) {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    } else add.current?.focus({ preventScroll: true });
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [value?.mark.key]);
  useLayoutEffect(() => {
    if (removing)
      dialog.current
        ?.querySelector<HTMLButtonElement>(".mj-confirm button")
        ?.focus();
    else if (
      dialog.current?.open &&
      !dialog.current.contains(document.activeElement)
    )
      (input.current ?? add.current)?.focus({ preventScroll: true });
  }, [removing, marks]);
  function back() {
    report("");
    if (removing) {
      remove(false);
      return;
    }
    if (!value || initial) {
      close();
      return;
    }
    set(null);
    edit(null);
  }
  function apply(next: MapMark | null) {
    const result = updateMarks(original, next);
    if (!result.ok) {
      report(result.message);
      return;
    }
    change(result.marks);
    if (next) choose(next);
    else close();
  }
  function distance(point: Destination) {
    const length = itinerary(pose, point).length;
    return length < 0.3 ? "Tại đây" : Math.ceil(length) + " m";
  }
  return (
    <dialog
      className="map-journal"
      ref={dialog}
      aria-labelledby="mj-heading"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        back();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          !value &&
          e.code === "KeyJ" &&
          !e.repeat &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.metaKey &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          close();
        }
      }}
    >
      <header className="mj-head">
        <Compass bearing={angle} />
        <small>
          <i />
          {marks.length} / {maxMarks} mốc cá nhân
        </small>
        <h2 id="mj-heading">
          {value ? (original ? "Sửa mốc" : "Lưu mốc") : "Sổ mốc"}
        </h2>
        <button
          type="button"
          className="mj-close"
          onClick={back}
          aria-label={value ? "Hủy" : "Đóng sổ mốc"}
        >
          <Glyph d="m6 6 12 12M6 18 18 6" />
        </button>
      </header>
      {value ? (
        <form
          className="mj-page"
          onSubmit={(e) => {
            e.preventDefault();
            if (removing) return;
            const name = markTitle(value.mark.name);
            if (!name) {
              report("Hãy đặt tên cho mốc.");
              input.current?.focus();
              return;
            }
            apply({ ...value, mark: { ...value.mark, name } });
          }}
        >
          <label className="mj-name">
            Tên mốc
            <input
              ref={input}
              type="text"
              autoComplete="off"
              maxLength={30}
              value={value.mark.name}
              onChange={(e) => {
                report("");
                set({
                  ...value,
                  mark: { ...value.mark, name: e.target.value },
                });
              }}
            />
          </label>
          <fieldset className="mj-choices">
            <legend>Biểu tượng</legend>
            {stamps.map((stamp, i) => (
              <button
                type="button"
                key={stamp.name}
                aria-pressed={value.mark.stamp === i}
                onClick={() =>
                  set({ ...value, mark: { ...value.mark, stamp: i } })
                }
              >
                <i style={{ background: stamp.color }}>
                  <Glyph d={stamp.path} />
                </i>
                {stamp.name}
              </button>
            ))}
          </fieldset>
          <label className="mj-range">
            Hướng nhìn khi đến
            <span>
              <i style={{ transform: "rotate(" + angle + "deg)" }}>
                <Glyph d={rose} />
              </i>
              {compass(angle)}
            </span>
            <input
              aria-label="Hướng nhìn khi đến"
              type="range"
              min={0}
              max={359}
              value={angle}
              aria-valuetext={compass(angle)}
              onChange={(e) =>
                set({
                  ...value,
                  mark: { ...value.mark, bearing: Number(e.target.value) },
                })
              }
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {removing ? (
            <div className="mj-confirm">
              <p role="alert">Xóa mốc này khỏi sổ?</p>
              <div className="mj-foot">
                <button type="button" onClick={back}>
                  Giữ lại
                </button>
                <button
                  type="button"
                  className="mj-drop"
                  onClick={() => apply(null)}
                >
                  Xác nhận xóa
                </button>
              </div>
            </div>
          ) : (
            <div className="mj-foot">
              {original ? (
                <button
                  className="mj-trash"
                  type="button"
                  onClick={() => remove(true)}
                >
                  Xóa khỏi sổ
                </button>
              ) : (
                <button type="button" onClick={back}>
                  Hủy
                </button>
              )}
              <button type="submit" className="mj-submit">
                <Glyph d="m4 12 5 5L20 6" />
                {original ? "Lưu thay đổi" : "Lưu mốc"}
              </button>
            </div>
          )}
        </form>
      ) : (
        <div className="mj-page">
          <button
            ref={add}
            type="button"
            className="mj-add"
            onClick={() => {
              const next = draft(
                { id: "pin", x: pose.x, z: pose.z },
                angle,
                marks.length + 1,
              );
              next.mark.stamp = 1;
              set(next);
              edit(null);
            }}
          >
            <Glyph d="M12 2v4m0 12v4M2 12h4m12 0h4 M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16 M12 11v2" />{" "}
            Lưu vị trí hiện tại <b>+</b>
          </button>
          {!marks.length && (
            <p className="mj-hint">
              Ghi lại chỗ đứng và hướng nhìn của bạn, hoặc chọn một điểm trên
              bản đồ để lưu vào sổ.
            </p>
          )}
          {marks.map((point) => (
            <div key={point.mark.key} className="mj-item">
              <button type="button" onClick={() => choose(point)}>
                <i style={{ background: stamps[point.mark.stamp].color }}>
                  <Glyph d={stamps[point.mark.stamp].path} />
                </i>
                <span>
                  {point.mark.name}
                  <small>
                    {distance(point)} · {compass(point.mark.bearing)}
                  </small>
                </span>
              </button>
              <button
                type="button"
                aria-label={"Sửa mốc " + point.mark.name}
                onClick={() => {
                  set(point);
                  edit(point);
                }}
              >
                <Glyph d={pen} />
              </button>
            </div>
          ))}
          {saved.length > 0 && (
            <section className="mj-places">
              <h3>Địa điểm đã ghim</h3>
              {saved.map((id) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => choose(zones.find((z) => z.id === id)!)}
                >
                  <Glyph d={symbols[id]} />
                  {siteName(id)}
                  <Glyph d="m9 5 7 7-7 7" />
                </button>
              ))}
            </section>
          )}
          <p className="mj-local">Chỉ lưu trên trình duyệt này.</p>
        </div>
      )}
    </dialog>
  );
}
