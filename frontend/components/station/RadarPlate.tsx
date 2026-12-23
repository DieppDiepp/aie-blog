import { radarScale, radarUnit } from "./wayfinding";
import { islandPath } from "./archipelago";
import { useId, useEffect, useState, type Ref } from "react";
import { loadMarks, marksKey, stamps, type MapMark } from "./map-marks";
import { symbols } from "./landmarks";
import { zones } from "./zones";
import type { Destination } from "./atlas";

const ink = "#0b1723";
const ivory = "#fff6e8";
const copper = "#ff783d";
const grid = Array.from({ length: 7 }, (_, i) => {
  const n = 12.5 * (i + 1);
  return `M${n} 0V100M0 ${n}H100`;
}).join("");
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
      <rect width="100" height="100" rx="5" fill={ink} />
      <g fill="none">
        <path d={grid} stroke="#849fb5" strokeOpacity=".18" strokeWidth=".5" />
        <circle
          cx="50"
          cy="50"
          r="45"
          stroke="#7f9aaf"
          strokeOpacity=".62"
          strokeDasharray=".75 3.25"
          pathLength="240"
          strokeLinecap="butt"
          strokeWidth="2.4"
        />
        <path
          d="M4 12V4H12M88 4H96V12M96 88V96H88M12 96H4V88"
          stroke="#a4bdcd"
          strokeWidth="1"
        />
        <path
          d="M3 50H10M90 50H97M50 90V97"
          stroke={copper}
          strokeWidth="1.5"
        />
      </g>
      <g transform={`translate(50 50) scale(${radarScale}) translate(-50 -50)`}>
        <path
          d={islandPath}
          transform={`translate(50 50) scale(${radarUnit})`}
          fill="#294154"
          stroke="#91aabc"
          strokeWidth="1.45"
        />
        <path d={spokes} stroke="#9bb1c2" strokeWidth="5.5" />
        <path d={spokes} stroke={ink} strokeWidth="2.5" />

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
        {/* The live polyline supplies both the route and its dark edging. */}
        <use href={`#${route}`} stroke={ink} strokeWidth="11" />
        <g stroke={copper} strokeWidth="6">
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
                r={r + 1.7}
                fill={active ? copper : ink}
                stroke={active ? ivory : "#6a8da4"}
                strokeWidth="1.3"
              />
              <path
                d={symbols[id]}
                transform={`scale(${id === "core" ? 0.8 : 0.88}) translate(-12 -12)`}
                fill="none"
                stroke={active ? ink : ivory}
                strokeWidth="3.1"
              />
            </g>
          );
        })}
        {destination?.id === "pin" && (
          <g
            transform={`translate(${50 + destination.x * radarUnit} ${50 + destination.z * radarUnit}) scale(2.45)`}
          >
            <circle r="5" fill={ink} stroke={ivory} strokeWidth="1" />
            <path d="M0 -4 3 0 0 4 -3 0Z" fill={copper} />
          </g>
        )}
      </g>
      <path d="M44 1H56V12H44Z" fill={ink} />
      <path d="M48 10V4l4 6V4" stroke={ivory} strokeWidth="1.45" fill="none" />
      <path d="M50 12l3.2 5-3.2-1-3.2 1Z" fill={copper} />
    </svg>
  );
}
