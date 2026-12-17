import { useId, useEffect, useState, type Ref } from "react";
import { loadMarks, marksKey, stamps, type MapMark } from "./map-marks";
import { symbols } from "./landmarks";
import { zones } from "./zones";
import type { Destination } from "./atlas";

const ink = "#102f3d";
const ivory = "#fff6dc";
const copper = "#f96a21";
const bearings = [0, 90, 180, 270];
const spokes = zones
  .filter(({ id }) => id !== "core")
  .map(({ x, z }) => `M50 50l${2 * x} ${2 * z}`)
  .join("");

export default function RadarPlate({
  destination,
  path,
  mapOpen,
}: {
  mapOpen: boolean;
  destination: Destination | null;
  path: Ref<SVGPolylineElement>;
}) {
  const route = useId();
  // Read only on entry, on returning from the chart or on another tab's
  // storage event. Neither layout nor storage belongs on the walking tick.
  const [marks, setMarks] = useState<MapMark[]>([]);
  useEffect(() => {
    if (mapOpen) return;
    setMarks(loadMarks());
    function sync(e: StorageEvent) {
      if (e.key === marksKey || e.key === null) setMarks(loadMarks());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [mapOpen]);
  return (
    <svg
      viewBox="0 0 100 100"
      width="100"
      height="100"
      aria-hidden="true"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle
        cx="50"
        cy="50"
        r="49"
        fill={ink}
        stroke="#ffc784"
        strokeWidth="1.5"
      />
      <g fill="none" stroke={ivory}>
        <circle
          cx="50"
          cy="50"
          r="46"
          strokeDasharray=".9 5.1"
          pathLength="288"
          strokeLinecap="butt"
          strokeWidth="2"
        />
        {bearings.map((angle) => (
          <path
            key={angle}
            transform={`rotate(${angle} 50 50)`}
            d="M50 2.5V7"
            strokeWidth="1.5"
          />
        ))}
      </g>

      <circle cx="50" cy="50" r="43" fill="#538366" stroke="#ffdfa2" />
      <circle
        cx="50"
        cy="50"
        r="40"
        fill="none"
        stroke="#91b868"
        strokeWidth="4"
        strokeDasharray="5 2"
      />
      <circle
        cx="50"
        cy="50"
        r="36"
        fill="#abd3cc"
        stroke={ivory}
        strokeWidth="3"
      />
      <circle
        cx="50"
        cy="50"
        r="21.5"
        fill="#d1e6dc"
        stroke="#a98459"
        strokeWidth="4.5"
      />
      <circle
        cx="50"
        cy="50"
        r="21.5"
        fill="none"
        stroke={ivory}
        strokeWidth="3"
      />
      {bearings.map((angle) => (
        <g key={angle} transform={`rotate(${angle} 50 50)`}>
          <path
            d="M48 12H52V29H48Z"
            fill={ivory}
            stroke="#b49872"
            strokeWidth=".8"
          />
          <path
            d="M48 16H52M48 19H52M48 22H52"
            stroke="#dfc29b"
            strokeWidth=".8"
          />
          <path d="M50 30V40" stroke="#80aca6" />
          <path d="M50 32l2 3-2 3-2-3z" fill="#62928b" />
        </g>
      ))}
      <path d={spokes} stroke="#ae8459" strokeWidth="5.5" />
      <path d={spokes} stroke={ivory} strokeWidth="4" />
      <path d="M50 1l4.5 10L50 9l-4.5 2z" fill={copper} stroke={ivory} />
      <path d="M50 2.5V9l-4 1.2z" fill={ivory} />

      {marks.map(({ x, z, mark }) => (
        <path
          key={mark.key}
          className="radar-mark"
          fill={stamps[mark.stamp].color}
          stroke={ivory}
          strokeWidth={1.2}
          transform={`translate(${50 + x * 2} ${50 + z * 2})`}
          d="M0-4 3.3 0 0 4 -3.3 0Z"
        />
      ))}
      {/* The live polyline supplies both the route and its paper edging. */}
      <use href={`#${route}`} stroke={ivory} strokeWidth="5" />
      <g stroke="#d94611" strokeWidth="2.7">
        <polyline id={route} ref={path} fill="none" />
      </g>

      {zones.map(({ id, x, z, radius }) => {
        const active = id === destination?.id;
        const r = radius * 2;
        return (
          <g key={id} transform={`translate(${50 + 2 * x} ${50 + 2 * z})`}>
            <circle
              r={r + 1}
              fill={active ? copper : "#b97a43"}
              stroke={active ? ink : ivory}
              strokeWidth={active ? 1.7 : 1}
            />
            <circle
              r={r - (active ? 1.2 : 0.4)}
              fill={active ? ivory : ink}
              stroke={active ? "none" : "#ffda98"}
            />
            <path
              d={symbols[id]}
              transform={`scale(${id === "core" ? 0.6 : 0.46}) translate(-12 -12)`}
              fill="none"
              stroke={active ? ink : ivory}
              strokeWidth="2.8"
            />
          </g>
        );
      })}
      {destination?.id === "pin" && (
        <g
          transform={`translate(${50 + destination.x * 2} ${50 + destination.z * 2})`}
        >
          <circle r="5" fill={ink} stroke={ivory} strokeWidth="1" />
          <path d="M0 -4 3 0 0 4 -3 0Z" fill="#ffac47" />
        </g>
      )}
    </svg>
  );
}
