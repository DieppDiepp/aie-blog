import { radarScale, radarUnit } from "./wayfinding";
import { islandPath } from "./archipelago";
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
  .map(({ x, z }) => `M50 50l${radarUnit * x} ${radarUnit * z}`)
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

      <circle cx="50" cy="50" r="44" fill="#245765" stroke="#d0ad78" />
      <g transform={`translate(50 50) scale(${radarScale}) translate(-50 -50)`}>
        <path
          d={islandPath}
          transform={`translate(50 50) scale(${radarUnit})`}
          fill="#bddbd0"
          stroke="#ffedb8"
          strokeWidth=".68"
        />
        <circle
          cx="50"
          cy="50"
          r="12.7"
          fill="none"
          stroke="#aa895c"
          strokeWidth="1.4"
        />
        <path d={spokes} stroke="#ae8459" strokeWidth="5.5" />
        <path d={spokes} stroke={ivory} strokeWidth="4" />

        {marks.map(({ x, z, mark }) => (
          <path
            key={mark.key}
            className="radar-mark"
            fill={stamps[mark.stamp].color}
            stroke={ivory}
            strokeWidth={1.2}
            transform={`translate(${50 + x * radarUnit} ${50 + z * radarUnit}) scale(2.45)`}
            d="M0-4 3.3 0 0 4 -3.3 0Z"
          />
        ))}
        {/* The live polyline supplies both the route and its paper edging. */}
        <use href={`#${route}`} stroke={ivory} strokeWidth="10" />
        <g stroke="#d94611" strokeWidth="5.6">
          <polyline id={route} ref={path} fill="none" />
        </g>

        {zones.map(({ id, x, z, radius }) => {
          const active = id === destination?.id;
          const r = radius * radarUnit;
          return (
            <g
              key={id}
              transform={`translate(${50 + radarUnit * x} ${50 + radarUnit * z}) scale(2.55)`}
            >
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
                transform={`scale(${id === "core" ? 0.72 : 0.62}) translate(-12 -12)`}
                fill="none"
                stroke={active ? ink : ivory}
                strokeWidth="2.8"
              />
            </g>
          );
        })}
        {destination?.id === "pin" && (
          <g
            transform={`translate(${50 + destination.x * radarUnit} ${50 + destination.z * radarUnit}) scale(2.45)`}
          >
            <circle r="5" fill={ink} stroke={ivory} strokeWidth="1" />
            <path d="M0 -4 3 0 0 4 -3 0Z" fill="#ffac47" />
          </g>
        )}
      </g>
      <path d="M50 1l4.5 10L50 9l-4.5 2z" fill={copper} stroke={ivory} />
      <path d="M50 2.5V9l-4 1.2z" fill={ivory} />
    </svg>
  );
}
