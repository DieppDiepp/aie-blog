import { memo, useId, useEffect, useState, type Ref } from "react";
import { radarScale, radarUnit } from "./wayfinding";
import { bridges, islandPath } from "./archipelago";
import { gardenPlan } from "./map-gardens";
import { loadMarks, marksKey, stamps, type MapMark } from "./map-marks";
import { symbols } from "./landmarks";
import type { Destination } from "./atlas";

const ink = "#0b1723";
const ivory = "#fff6e8";
const copper = "#ff783d";
const grid = Array.from({ length: 7 }, (_, i) => {
  const n = 12.5 * (i + 1);
  return `M${n} 0V100M0 ${n}H100`;
}).join("");
const gardenPlans = bridges.map((b) => gardenPlan(b, "radar"));
const ground = {
  plaza: "#3c584c",
  desk: "#62465b",
  sky: "#345979",
  lab: "#70513d",
};
const pixelsPerMetre = radarUnit * radarScale;
const spokes = gardenPlans
  .map(({ bridge: { site } }) => `M0 0L${site.x} ${site.z}`)
  .join("");

// Keep the four pictograms beyond the playable coast. At this scale a
// badge over the pavilion would conceal the entrance and its saved pins.
const legend = gardenPlans.map(({ bridge: { site, radius } }) => {
  const x = 50 + Math.sign(site.x) * 39;
  const y = 50 + Math.sign(site.z) * 40;
  const dx = 50 + site.x * pixelsPerMetre - x;
  const dy = 50 + site.z * pixelsPerMetre - y;
  const t = 1 - (radius * pixelsPerMetre) / Math.hypot(dx, dy);
  return {
    id: site.id,
    x,
    y,
    leader: `M${dx * 0.36} ${dy * 0.36}L${dx * t} ${dy * t}`,
  };
});

const Geography = memo(function Geography() {
  return (
    <g transform={`translate(50 50) scale(${pixelsPerMetre})`}>
      <path d={islandPath} fill="#567184" stroke="#d3d3c6" strokeWidth="2.2" />
      <path d={spokes} stroke="#132432" strokeWidth="2" />
      {gardenPlans.map(({ bridge: { site, radius }, start, shore, trail }) => (
        <g
          key={site.id}
          transform={`translate(${site.x} ${site.z}) rotate(${start - 90})`}
        >
          <circle r={radius - 1} fill={ground[site.id]} />
          <path
            d={trail}
            stroke="#ffe8b7"
            strokeOpacity=".57"
            strokeWidth="1.7"
            fill="none"
          />
          <polygon
            points={shore}
            fill="#50bac3"
            stroke="#a8ebe3"
            strokeWidth="1.3"
          />
          <path d={`M0 0V${radius}`} stroke="#efd09e" strokeWidth="3" />
          <circle
            r={site.radius}
            fill="#253848"
            stroke={ivory}
            strokeWidth="2"
          />
        </g>
      ))}
      <circle r="6" fill={copper} stroke="#ffdeaa" strokeWidth="2.5" />
    </g>
  );
});

function RadarPlate({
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
    function sync(e?: StorageEvent) {
      if (e && e.key !== marksKey && e.key !== null) return;
      const next = loadMarks();
      setMarks((last) => (last.length || next.length ? next : last));
    }
    sync();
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
          strokeOpacity=".46"
          strokeDasharray=".75 3.25"
          pathLength="240"
          strokeLinecap="butt"
          strokeWidth="2.4"
        />
        <path
          d="M3 50H10M90 50H97M50 90V97"
          stroke={copper}
          strokeWidth="1.5"
        />
      </g>
      <Geography />
      {legend.map(({ id, x, y, leader }) => {
        const active = id === destination?.id;
        return (
          <g key={id} transform={`translate(${x} ${y})`}>
            <path d={leader} stroke={active ? copper : "#a1b9c5"} />
            {active && (
              <rect x="-8" y="-8" width="16" height="16" rx="2" fill={copper} />
            )}
            <path
              d={symbols[id]}
              transform="scale(.57) translate(-12 -12)"
              fill="none"
              stroke={active ? ink : ivory}
              strokeWidth="2.65"
            />
          </g>
        );
      })}
      <g transform={`translate(50 50) scale(${radarScale}) translate(-50 -50)`}>
        {/* The live polyline supplies both the route and its dark edging. */}
        <use href={`#${route}`} stroke={ink} strokeWidth="11" />
        <g stroke={copper} strokeWidth="6">
          <polyline id={route} ref={path} fill="none" />
        </g>
        {marks.map(({ x, z, mark }) => (
          <path
            key={mark.key}
            className="radar-mark"
            fill={stamps[mark.stamp].color}
            stroke={ivory}
            strokeWidth="1.6"
            transform={`translate(${50 + x * radarUnit} ${50 + z * radarUnit}) scale(2.65)`}
            d="M0-4 3.3 0 0 4 -3.3 0Z"
          />
        ))}
        {destination && (
          <g
            transform={`translate(${50 + destination.x * radarUnit} ${50 + destination.z * radarUnit}) scale(2.45)`}
          >
            <circle r="6" fill={ink} stroke={ivory} strokeWidth="1.5" />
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

export default memo(RadarPlate);
