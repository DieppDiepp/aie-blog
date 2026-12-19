import { planters, sailHeights, superstructure } from "./ship-layout";
import { woods } from "./woodland";
import {
  shoreRadius,
  waterline,
  trailheads,
  traceTrails,
  tarn,
} from "./terrain";
import { islandPath, bridges } from "./archipelago";
import { atlasScale } from "./atlas";
import { elderRadius } from "./deck-bounds";
import { table } from "./chess-place";
import { zones } from "./zones";

const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const polar = (angle: number, radius: number) =>
  `rotate(${angle}) translate(${radius} 0) rotate(${-angle})`;

// The original engraving of the central promenades used 17 units per metre.
const hubScale = atlasScale / 17;
const pigments = {
  sky: ["#ffe4b7", "#72a2ba", "#243751"],
  stone: ["#fffde9", "#f4e3c4", "#ccae88"],
  marble: ["#f1f6ed", "#c0dee1", "#87afb6"],
  bronze: ["#ffe4a0", "#e88d46", "#8a4130"],
  glass: ["#dcfcfb", "#51afbc", "#1b435d"],
  water: ["#aff5dd", "#44c6c4", "#277987"],
  grass: ["#dfdb78", "#8bb75e", "#39785e"],
  green: ["#dce976", "#72aa49", "#205850"],
  pine: ["#92cf7a", "#419462", "#164647"],
  flame: ["#ffcf58", "#fa6c31", "#af3730"],
  cherry: ["#fff2d9", "#ffa4a2", "#ad4d69"],
  amber: ["#ffedac", "#dc973d", "#a54b2e"],
  cloud: ["#fffae1", "#daeddf", "#83c2ce"],
};

function Paint() {
  return (
    <defs>
      <path id="a-shore" d={islandPath} />
      <linearGradient id="a-fairing" x2=".87" y2=".44">
        <stop stopColor="#fffaed" />
        <stop offset=".33" stopColor="#eed9ae" />
        <stop offset=".74" stopColor="#b68463" />
        <stop offset="1" stopColor="#715444" />
      </linearGradient>
      <linearGradient id="a-forest" x2=".54" y2="1">
        <stop stopColor="#daec79" />
        <stop offset=".3" stopColor="#85ac43" />
        <stop offset="1" stopColor="#173f3a" />
      </linearGradient>
      <pattern
        id="a-crowns"
        width="21"
        height="19"
        patternUnits="userSpaceOnUse"
      >
        <path fill="#234c3b" d="M0 0H21V19H0Z" />
        <circle cx="12" cy="11" r="8.4" fill="url(#a-forest)" />
        <circle cx="5" cy="5" r="7.5" fill="url(#a-green)" />
        <circle cx="3" cy="16" r="5" fill="url(#a-pine)" />
        <path
          fill="#ffe194"
          opacity=".61"
          d="M2 4l2-3 3 1zm8 5 3-3 1 1zm3 3 4-2 1 2z"
        />
      </pattern>
      <g id="a-promenade">
        <circle r="126" cy="19" cx="4" fill="#122337" opacity=".41" />
        <circle
          r="124"
          cy="15"
          fill="#122637"
          stroke="#865b38"
          strokeWidth="3"
        />
        <circle
          r="125"
          cy="13"
          fill="none"
          stroke="#ff9937"
          strokeWidth="2"
          strokeDasharray="15 3 2 3"
        />
        <circle
          r="130"
          cy="6"
          fill="url(#a-fairing)"
          stroke="#995733"
          strokeWidth="1.4"
        />
        <circle
          r="131"
          cy="3"
          fill="#1b3542"
          stroke="#5e473c"
          strokeWidth="1.1"
        />
        <circle
          r="130"
          cy="1"
          fill="none"
          stroke="#ffca70"
          strokeWidth="1.8"
          strokeDasharray="3 4"
        />
        <circle
          r="130"
          cy="-2"
          fill="url(#a-fairing)"
          stroke="#fff9db"
          strokeWidth="2"
        />
        <circle
          r="125"
          cy="-1"
          fill="none"
          stroke="#9c622c"
          strokeWidth="1.7"
          strokeDasharray="23 1.5"
        />
      </g>
      {Object.entries(pigments).map(([name, colors]) => (
        <radialGradient key={name} id={`a-${name}`} cx="32%" cy="22%" r="81%">
          <stop stopColor={colors[0]} />
          <stop offset=".53" stopColor={colors[1]} />
          <stop offset="1" stopColor={colors[2]} />
        </radialGradient>
      ))}
      <pattern
        id="a-tile"
        width="32"
        height="32"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(35)"
      >
        <path
          d="M32 0H0V32M0 16H32M16 0V32"
          stroke="#8a6046"
          strokeOpacity=".21"
          fill="none"
        />
        <path fill="#fff6d5" opacity=".3" d="M0 0h16v16H0z" />
      </pattern>
      <pattern
        id="a-mosaic"
        width="48"
        height="48"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M0 0L48 48M0 48L48 0"
          stroke="#517783"
          strokeWidth="1.2"
          opacity=".33"
        />
        <path
          d="M0 0L48 48M0 48L48 0"
          transform="translate(0 1)"
          stroke="#fffcef"
          opacity=".64"
        />
        <path d="M24 20L28 24L24 28L20 24Z" fill="#497381" opacity=".46" />
        <path
          d="M0 0L24 24L0 48ZM48 0L24 24L48 48Z"
          fill="#fffef1"
          opacity=".14"
        />
      </pattern>
      <pattern
        id="a-checks"
        width="14"
        height="14"
        patternUnits="userSpaceOnUse"
      >
        <rect width="14" height="14" fill="#f5ce89" />
        <path d="M0 0h7v7H0zM7 7h7v7H7z" fill="#163a43" />
      </pattern>
      <pattern
        id="a-inlay"
        width="2"
        height="2"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <path
          d="M2 0H0V2"
          stroke="#496c7a"
          strokeOpacity=".29"
          strokeWidth=".07"
          fill="none"
        />
        <path d="M0 .23L.23 0 .46 .23 .23 .46Z" fill="#947046" opacity=".55" />
      </pattern>
      <g id="a-cloudBank" fill="url(#a-cloud)">
        <path d="M-127 22Q-121-9-83-6Q-80-42-46-35C-26-97 56-68 54-24Q93-39 105-8Q133-12 147 15Q104 43 55 37Q18 60-28 39Q-94 55-127 22" />
        <path d="M-96 12Q-90-10-69-4Q-57-37-22-25Q-8-42 14-37Q45-33 46-4Q83-18 95 10Q130 16 126 30Q81 48 51 38Q17 62-32 40Q-90 52-96 12" />
        <path
          d="M-124 20Q-115-8-83-5Q-75-40-46-34Q-24-90 30-55M-97 11Q-92-9-70-4Q-57-37-22-25M53-23Q85-39 103-9"
          fill="none"
          stroke="#fffcea"
          strokeWidth="3"
        />
      </g>
      <g id="a-tree">
        <ellipse cx="6" cy="8" rx="18" ry="15" fill="#143b3a" opacity=".4" />
        <path
          d="M-17-2Q-20-10-10-12Q-5-21 3-17Q14-19 15-9Q23-4 17 5Q18 14 9 14Q4 21-5 16Q-17 17-16 7Q-23 4-17-2"
          stroke="#214f46"
          strokeWidth="1.25"
        />
        <path d="M-15 5Q-22-1-13-6Q-14-14-5-13Q-1-19 5-13Q15-13 12-6Q18 0 10 5Q9 14 0 10Q-8 15-10 7Z" />
        <path
          fill="#fff4a5"
          opacity=".7"
          d="M-13-7q0-7 9-5l-4 3zm10 0q4-7 9-2l-3 1zm-14 8q0-5 4-5l-1 4zm10 3 5-4-1 4z"
        />
      </g>
      <g id="a-grove">
        <use
          href="#a-tree"
          fill="url(#a-pine)"
          transform="translate(23 9) scale(.86)"
        />
        <use
          href="#a-tree"
          fill="url(#a-green)"
          transform="translate(-22 6) scale(.74)"
        />
        <use href="#a-tree" transform="translate(2 -9) scale(1.18)" />
        <path
          fill="#ffe4a0"
          d="M-14 19l3-4 3 4-3 3zm10-3 2-3 2 3-2 2zm18 7 2-4 3 3-3 3z"
        />
      </g>
      <g id="a-fir" stroke="#143b43" strokeWidth="1.5">
        <path
          fill="url(#a-pine)"
          d="M0-23L10-5H6L15 7H10L18 17H-18L-10 7H-15L-6-5H-10Z"
        />
        <path
          fill="#caefd9"
          stroke="none"
          d="M0-21L6-10L0-13L-7-9Z M-4-4L-9 4L0 0Z"
        />
      </g>
      <g id="a-crystal" stroke="#305c86" strokeWidth="1.5">
        <path fill="#acfaff" d="M-12-4L0-22L12-4L8 11L0 18L-8 11Z" />
        <path fill="#469bcd" d="M0-22L12-4L8 11L0 18L4-4Z" />
        <path
          fill="#fffad2"
          stroke="none"
          d="M-14-25L-12-19L-6-17L-12-15L-14-9L-16-15L-22-17L-16-19Z"
        />
      </g>
      <g id="a-agave">
        <path
          fill="#297875"
          stroke="#174546"
          strokeWidth="1.6"
          d="M0-22L6-9L16-14L12-2L22 3L9 9L12 18L0 13L-12 18L-9 9L-22 3L-12-2L-16-14L-6-9Z"
        />
        <path
          fill="#bedf93"
          d="M0-14L3-4L10-7L6 0L13 5L3 4L0 11L-3 4L-13 5L-6 0L-10-7L-3-4Z"
        />
      </g>
      <g id="a-cypress">
        <path
          fill="url(#a-amber)"
          stroke="#794e33"
          strokeWidth="1.8"
          d="M0-25C-9-13-21 18 0 18C21 18 9-13 0-25Z"
        />
        <path
          fill="none"
          stroke="#ffe6a8"
          strokeWidth="2"
          d="M0-17V15M0 2L-6-4M0 9L7 2"
        />
      </g>
      <g id="a-rail" stroke="#89654b">
        <path d="M-5-15H5V15H-5Z" fill="url(#a-stone)" />
        <path d="M-3-11H3V11H-3Z" fill="url(#a-bronze)" />
      </g>
      <g id="a-lamp">
        <circle r="6" cx="2" cy="3" fill="#153745" opacity=".4" />
        <circle r="5.2" fill="url(#a-bronze)" stroke="#693d2a" />
        <circle r="3" fill="#fffbd3" />
      </g>
      <g id="a-terrace">
        <path
          d="M-44 0C-44-39 44-39 44 0S-44 39-44 0"
          fill="url(#a-grass)"
          stroke="#376250"
          strokeWidth="4"
        />
        <use href="#a-grove" />
      </g>
      <g id="a-port">
        <path
          d="M-43-383L-29-422L-13-434H13L29-422L43-383"
          fill="url(#a-bronze)"
          stroke="#193d45"
          strokeWidth="3"
        />
        <path
          d="M-32-381L-23-417L-10-428H10L23-417L32-381"
          fill="url(#a-stone)"
          stroke="#85532f"
          strokeWidth="2"
        />
        <circle
          cy="-402"
          r="18"
          fill="url(#a-glass)"
          stroke="#b46a33"
          strokeWidth="3"
        />
        <path
          d="M0-417L5-406L13-402L5-398L0-387L-5-398L-13-402L-5-406Z"
          fill="#fff6c6"
        />
      </g>
      <mask
        id="a-rim"
        maskUnits="userSpaceOnUse"
        x="-500"
        y="-500"
        width="1000"
        height="1000"
      >
        <circle r="493" fill="white" />
        <circle r="390" fill="black" />
      </mask>
    </defs>
  );
}

function Sky() {
  return (
    <>
      <rect
        width="1000"
        height="1000"
        x="-500"
        y="-500"
        fill="url(#a-sky)"
        opacity=".29"
      />
      <g fill="none" stroke="#fffbdc" strokeOpacity=".21" strokeWidth="1.2">
        <circle r="451" />
        <circle r="463" strokeDasharray="1 8" />
        <circle r="484" />
        <path d="M-500-500L500 500M500-500L-500 500M0-500V500M-500 0H500" />
      </g>
      {[
        [-330, -425, 1.55],
        [-491, -297, 1],
        [-215, -355, 0.64],
        [457, -390, 1.72],
        [338, -313, 0.72],
        [280, -476, 0.74],
        [-490, 106, 0.76],
        [-410, 367, 1.76],
        [-274, 428, 0.92],
        [-146, 490, 1.1],
        [510, 177, 0.8],
        [327, 390, 1.35],
        [469, 465, 1.3],
      ].map(([x, y, s]) => (
        <use
          key={x}
          href="#a-cloudBank"
          transform={`translate(${x} ${y}) scale(${s})`}
          opacity=".82"
        />
      ))}
    </>
  );
}

const gardens = {
  desk: { ground: "#a4be7d", tree: "tree", accent: "tree", color: "cherry" },
  plaza: { ground: "#adc181", tree: "cypress", accent: "tree", color: "amber" },
  lab: { ground: "#e0b688", tree: "agave", accent: "lamp", color: "bronze" },
  sky: { ground: "#8abccc", tree: "fir", accent: "crystal", color: "glass" },
};

// Keep the beds inside the rim and leave the approach to each door open.
function IslandGardens() {
  return bridges.map((bridge) => {
    const { site, radius, x, z } = bridge;
    const pool = tarn(bridge),
      marks = trailheads(bridge);
    let trail = "";
    const pen =
      (command: string) =>
      (...p: number[]) => {
        trail += command + p.map((n) => n.toFixed(2)).join(" ");
      };
    traceTrails(
      {
        moveTo: pen("M"),
        lineTo: pen("L"),
        closePath: pen("Z"),
        bezierCurveTo: pen("C"),
        quadraticCurveTo: pen("Q"),
      },
      marks,
    );
    const { ground, tree, accent, color } = gardens[site.id];
    const start = (Math.atan2(-z, -x) * 180) / Math.PI;
    const edge = radius * atlasScale;
    const bed = edge - 12;
    const shore = steps(36)
      .map((i) => {
        const angle = (i * Math.PI) / 18,
          r = shoreRadius(angle) * waterline;
        return [
          (pool.x + pool.rx * r * Math.cos(angle)).toFixed(2),
          (pool.z + pool.rz * r * Math.sin(angle)).toFixed(2),
        ].join(",");
      })
      .join(" ");
    // Batch the footprints into one engraved layer per island.
    const canopy = woods
      .find((w) => w.bridge === bridge)!
      .trees.map((p) => {
        const dx = ((p.x - site.x) * atlasScale).toFixed(1),
          dz = ((p.z - site.z) * atlasScale).toFixed(1);
        const r = (p.scale * 1.32 * atlasScale).toFixed(1);
        const diameter = (Number(r) * 2).toFixed(1);
        return `M${dx} ${dz}m-${r} 0a${r} ${r} 0 1 0 ${diameter} 0a${r} ${r} 0 1 0 -${diameter} 0z`;
      })
      .join("");
    return (
      <g
        key={site.id}
        transform={`translate(${site.x * atlasScale} ${site.z * atlasScale})`}
      >
        <circle r={edge} fill={ground} opacity=".76" />
        <circle r={edge - 4} fill="none" stroke="#fff1cf" strokeWidth="2" />
        <g transform={`rotate(${start - 90}) scale(${atlasScale})`}>
          <path
            d={trail}
            fill="none"
            stroke="#785531"
            strokeWidth="2.45"
            opacity=".46"
          />
          <path d={trail} fill="none" stroke="#ffedbd" strokeWidth="1.65" />
          <path d={`M0 0V${radius}`} stroke="#fcdfa1" strokeWidth="2.8" />
          <polygon
            points={shore}
            fill="url(#a-water)"
            stroke="#ffefd1"
            strokeWidth=".68"
          />
          <polygon
            points={shore}
            fill="none"
            stroke="#33b3b9"
            strokeWidth=".27"
          />
          {marks.map((p, j) => (
            <g key={j} transform={`translate(${p.x} ${p.z})`}>
              <circle
                r={p.radius + 1.6}
                fill="url(#a-stone)"
                stroke="#fbe3b4"
                strokeWidth=".47"
              />
              <circle
                r={p.radius * 0.85}
                fill={`url(#a-${color})`}
                stroke="#654235"
                strokeWidth=".32"
              />
              <circle
                r={p.radius + 3}
                fill="none"
                stroke="#7b5935"
                strokeWidth=".36"
                strokeDasharray=".7 1"
              />
            </g>
          ))}
        </g>
        <defs>
          <path id={`a-crowns-${site.id}`} d={canopy} />
        </defs>
        <use
          href={`#a-crowns-${site.id}`}
          transform="translate(2 4)"
          fill="#143328"
          opacity=".34"
        />
        <use
          href={`#a-crowns-${site.id}`}
          fill="url(#a-crowns)"
          stroke="#304536"
          strokeWidth=".42"
        />
        {steps(15).map((i) => (
          <use
            key={i}
            href={`#a-${i % 3 === 1 ? accent : tree}`}
            transform={`${polar(start + 27 + i * (306 / 14), bed + (i % 3 === 1 ? -5 : 5))} scale(${i % 3 === 1 ? 0.45 : 0.57})`}
            fill={`url(#a-${color})`}
          />
        ))}
      </g>
    );
  });
}

// Below the mapped shoreline so the same four routes remain legible.
// The decks use real world metres. The fin tips are shown in elevation.
function ShipWorks() {
  const { sails, conservatory, dock } = superstructure;
  return (
    <g transform={`scale(${atlasScale})`} strokeLinejoin="round">
      {planters.map((p) => (
        <g key={p.x} transform={`translate(${p.x} ${p.z})`}>
          <ellipse
            rx="2.62"
            ry="3.91"
            fill="url(#a-green)"
            stroke="#fff6da"
            strokeWidth=".6"
          />
          <use href="#a-tree" fill="url(#a-flame)" transform="scale(.115)" />
        </g>
      ))}
      <g id="a-service-spans" fill="none">
        {[-1, 1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`}>
            <path
              d="M7 -42 Q14 -44 22 -39 M36 -13 Q27 -8 24 0 Q27 8 36 13"
              stroke="#142537"
              strokeWidth="3.3"
            />
            <path
              d="M7 -42 Q14 -44 22 -39 M36 -13 Q27 -8 24 0 Q27 8 36 13"
              stroke="#fff3d4"
              strokeWidth="2.1"
            />
            <path
              d="M7 -42 Q14 -44 22 -39 M36 -13 Q27 -8 24 0 Q27 8 36 13"
              stroke="#dc8242"
              strokeWidth=".43"
              strokeDasharray="2 .5"
            />
          </g>
        ))}
      </g>
      {[conservatory, sails, dock].map(({ x, z, radius }) => (
        <g
          key={x}
          transform={`translate(${x} ${z}) scale(1 ${x === 0 ? 0.73 : 1})`}
        >
          <circle r={radius} cx="1.1" cy="2.6" fill="#142f4d" opacity=".42" />
          <circle
            r={radius * 0.94}
            cy="1.21"
            fill="#122836"
            stroke="#5e4939"
            strokeWidth=".5"
          />
          <circle
            r={radius * 0.92}
            cy=".94"
            fill="none"
            stroke="#ffac49"
            strokeWidth=".48"
            strokeDasharray="2 .65"
          />
          <circle
            r={radius * 0.91}
            fill="url(#a-stone)"
            stroke="#fff7df"
            strokeWidth=".45"
          />
          <circle
            r={radius * 0.77}
            fill="url(#a-green)"
            stroke="#628339"
            strokeWidth="1.2"
            strokeDasharray="1.1 .41"
          />
          <circle
            r={radius * 0.64}
            fill="url(#a-glass)"
            stroke="#fff0d2"
            strokeWidth=".63"
          />
        </g>
      ))}
      <g transform={`translate(${sails.x} ${sails.z + 2})`}>
        {sailHeights.map((h, i) => (
          <g
            key={h}
            transform={`translate(${(i - 1) * 5.4} 0) scale(1 ${h / 31})`}
          >
            <path
              d="M-2.6 3 C-1.9 -5 -2 -14 4 -21 Q2 -14 2.6 3Z"
              fill="#243341"
              stroke="#623d26"
              strokeWidth=".5"
            />
            <path
              d="M-1.9 3 Q-1 -15 4 -21 Q2.4 -16 2.5 3Z"
              fill="url(#a-stone)"
              stroke="#ffe7b4"
              strokeWidth=".38"
            />
            <path
              d="M-.9 0l.68-2 M.1 0l.68-2 M1.1 0l.68-2"
              stroke="#d65814"
              strokeWidth=".61"
            />
          </g>
        ))}
      </g>
      <g transform={`translate(${conservatory.x} ${conservatory.z})`}>
        {[-3, 0, 3].map((z, i) => (
          <g key={i} transform={`translate(${i - 1} ${z})`}>
            <rect
              x="-4.64"
              y="-1.7"
              width="9.28"
              height="3.35"
              rx="1.26"
              fill="url(#a-glass)"
              stroke="#fff5de"
              strokeWidth=".38"
            />
            <path
              d="M-3 -1.5v3 M-1 -1.5v3 M1 -1.5v3 M3 -1.5v3"
              stroke="#fbe7be"
              strokeWidth=".31"
            />
          </g>
        ))}
      </g>
      <g transform={`translate(${dock.x} ${dock.z}) rotate(-18)`}>
        <rect
          x="-5.5"
          y="-4.2"
          width="11"
          height="8.4"
          rx="2"
          fill="url(#a-stone)"
          stroke="#d27833"
          strokeWidth=".55"
        />
        <path d="M-4 -3H4L3.4 0H-3.4Z" fill="#234253" />
        {[-2.5, 2.5].map((x) => (
          <circle
            key={x}
            cx={x}
            cy={1.5}
            r="1.55"
            fill="#203341"
            stroke="#ee762a"
            strokeWidth=".7"
          />
        ))}
      </g>
    </g>
  );
}

function Gardens() {
  return (
    <>
      <g mask="url(#a-rim)">
        <g transform="scale(1.104)">
          <circle
            r="408"
            cy="20"
            fill="#1a3b47"
            stroke="#264d54"
            strokeWidth="5"
          />
          <circle
            r="409"
            cy="13"
            fill="#365361"
            stroke="#b46b32"
            strokeWidth="4"
          />
          <circle
            r="406"
            cy="10"
            fill="#365361"
            stroke="#f6bb62"
            strokeWidth="5"
            strokeDasharray="25 6 3 6"
          />
          <circle
            r="408"
            fill="url(#a-stone)"
            stroke="#835030"
            strokeWidth="4"
          />
          <circle
            r="405"
            fill="url(#a-tile)"
            stroke="#fffcdf"
            strokeWidth="4"
          />
          <circle r="400" fill="none" stroke="#d06931" strokeWidth="3" />
          <circle r="370" fill="none" stroke="#93633b" strokeWidth="44" />
          <circle r="370" fill="none" stroke="url(#a-grass)" strokeWidth="40" />
          {steps(4).map((i) => (
            <g key={i} transform={`rotate(${90 * i})`}>
              <use href="#a-port" />
              {steps(7).map((j) => (
                <g
                  key={j}
                  transform={`rotate(${11.25 * (j + 1)}) translate(0 -370)`}
                >
                  <use
                    href="#a-terrace"
                    fill={j % 3 === 1 ? "url(#a-flame)" : "url(#a-green)"}
                  />
                </g>
              ))}
            </g>
          ))}
          <circle r="338" fill="none" stroke="#9d6839" strokeWidth="2" />
        </g>
      </g>
      {bridges.map(({ site }) => (
        <use
          href="#a-promenade"
          key={site.id}
          transform={`translate(${site.x * atlasScale} ${site.z * atlasScale})`}
        />
      ))}
      <ShipWorks />
      <circle r="390" fill="none" stroke="#ffe09a" strokeWidth="2" />
      <g transform={`scale(${atlasScale})`} strokeLinejoin="round">
        <use
          href="#a-shore"
          transform="translate(.28 .82)"
          fill="#124951"
          opacity=".74"
        />
        <use
          href="#a-shore"
          transform="translate(0 .33)"
          fill="#254459"
          stroke="#213642"
          strokeWidth=".31"
        />
        <use
          href="#a-shore"
          fill="url(#a-marble)"
          stroke="#9f6838"
          strokeWidth=".3"
        />
        <use
          href="#a-shore"
          fill="url(#a-inlay)"
          stroke="#fff0bd"
          strokeWidth=".115"
        />
      </g>
      <use
        href="#a-shore"
        transform={`scale(${atlasScale})`}
        fill="none"
        stroke="#f9cd8a"
        strokeWidth=".055"
        strokeDasharray=".42 .36"
      />
      <IslandGardens />
      <g transform={`scale(${hubScale})`} stroke="#b48351" fill="none">
        {[-1, 1].map((s) => (
          <g key={s} transform={`scale(1 ${s})`}>
            <path d="M-42 84V186L-18 210H18L42 186V84" strokeWidth="7" />
            <path
              d="M-42 84V186L-18 210H18L42 186V84"
              stroke="#fff3c4"
              strokeWidth="3"
            />
            <path d="M0 105V210" strokeDasharray="1 10" strokeWidth="17" />
            <path
              d="M0 128L11 151 0 174 -11 151Z"
              fill="#ffedba"
              strokeWidth="2"
            />
            <path d="M0 137L6 151 0 165 -6 151Z" fill="#42828a" />
          </g>
        ))}
        <path d="M-147 258H-32L0 226" strokeWidth="6" />
        <path d="M-147 258H-32L0 226" strokeWidth="3" stroke="#ffebb0" />
        <g transform={`translate(${table.x * 17} ${table.z * 17})`}>
          <circle r="48" fill="#42636a" strokeWidth="4" />
          <circle
            r="42"
            stroke="#ffdf98"
            strokeDasharray="2 4"
            strokeWidth="3"
          />
          <rect
            x="-28"
            y="-28"
            width="56"
            height="56"
            fill="url(#a-checks)"
            stroke="#fee3aa"
            strokeWidth="2"
          />
        </g>
      </g>
      {bridges.map(({ x, z, start, length, half }, i) => (
        <g
          key={i}
          transform={`rotate(${(Math.atan2(z, x) * 180) / Math.PI}) translate(${atlasScale * start} 0)`}
        >
          <rect
            y={-half * atlasScale - 2}
            width={atlasScale * length}
            height={2 * half * atlasScale + 4}
            fill="#436171"
            stroke="#935b2f"
            strokeWidth="2"
          />
          <path
            d={`M0 0h${atlasScale * length}`}
            stroke="#e6cb9b"
            strokeDasharray="1 7"
            strokeWidth={2 * half * atlasScale}
          />
          {[-half * atlasScale, half * atlasScale].map((y) => (
            <g key={y}>
              <path
                d={`M0 ${y}h${atlasScale * length}`}
                stroke="#ffce72"
                strokeWidth="3"
              />
              <use href="#a-lamp" y={y} />
              <use href="#a-lamp" x={atlasScale * length} y={y} />
            </g>
          ))}
        </g>
      ))}
      <g transform={`scale(${hubScale})`}>
        <circle r="113" fill="url(#a-stone)" stroke="#996638" strokeWidth="3" />
        <circle r="108" fill="url(#a-tile)" stroke="#fff7c5" strokeWidth="2" />
        <g transform="translate(0 -325) scale(1.25)">
          <use href="#a-grove" fill="url(#a-pine)" />
        </g>
        <g transform="translate(0 304)">
          <use href="#a-grove" fill="url(#a-flame)" />
        </g>
      </g>
    </>
  );
}

function Observatory() {
  return (
    <>
      <circle r="55" fill="url(#a-glass)" stroke="#f9dfa2" strokeWidth="3" />
      {[15, 30, 43, 51].map((r) => (
        <circle key={r} r={r} fill="none" stroke="#214960" strokeWidth="1.5" />
      ))}
      {steps(8).map((i) => (
        <path
          key={i}
          transform={`rotate(${i * 22.5})`}
          d="M-55 0H55"
          stroke="#fff1be"
          strokeWidth="1.7"
        />
      ))}
      <g transform="rotate(-38)">
        <path
          d="M-17-9H75V16H-17Z"
          fill="#17333c"
          opacity=".6"
          transform="translate(-5 6)"
        />
        <path
          d="M-19-8L74-12V12L-19 8Z"
          fill="url(#a-stone)"
          stroke="#473836"
          strokeWidth="2"
        />
        <path
          d="M-22-6H-12V6H-22ZM21-11H29V11H21ZM56-13H69V13H56Z"
          fill="url(#a-bronze)"
          stroke="#61402c"
          strokeWidth="2"
        />
        <path d="M70-13H76V13H70Z" fill="#17333c" />
        <path d="M-13-5L64-8" stroke="#fffce1" strokeWidth="3" />
      </g>
    </>
  );
}

function Pavilion() {
  return (
    <>
      <circle r="56" fill="url(#a-bronze)" stroke="#ffe6ac" strokeWidth="2" />
      {steps(16).map((i) => (
        <path
          key={i}
          transform={`rotate(${i * 22.5})`}
          d="M0 0L56 0L53 11Z"
          fill="#623120"
          opacity=".27"
          stroke="#783c26"
          strokeWidth="1.5"
        />
      ))}
      <circle r="37" fill="url(#a-glass)" stroke="#ffce83" strokeWidth="3" />
      <circle r="26" fill="url(#a-bronze)" stroke="#613626" strokeWidth="2" />
      <circle r="11" fill="url(#a-stone)" stroke="#984624" strokeWidth="2" />
    </>
  );
}

function Laboratory() {
  return (
    <g transform="rotate(-24)">
      <circle r="54" fill="url(#a-stone)" stroke="#f1b960" strokeWidth="3" />
      <path
        d="M-41 0H41M0-38V38"
        fill="none"
        stroke="#344e56"
        strokeWidth="15"
      />
      <path
        d="M-41 0H41M0-38V38"
        fill="none"
        stroke="#68cfd0"
        strokeWidth="7"
      />
      {[-1, 0, 1].map((i) => (
        <g key={i} transform={`translate(${i * 31} 0)`}>
          <rect
            x="-14"
            y="-27"
            width="28"
            height="60"
            rx="13"
            fill="#17454d"
            opacity=".45"
          />
          <rect
            x="-14"
            y="-32"
            width="28"
            height="60"
            rx="13"
            fill="url(#a-stone)"
            stroke="#876c54"
            strokeWidth="2"
          />
          <path d="M-13 11H13M-13-15H13" stroke="#ef6022" strokeWidth="6" />
          <circle
            cy="-2"
            r="11"
            fill="url(#a-glass)"
            stroke="#88442a"
            strokeWidth="2"
          />
        </g>
      ))}
    </g>
  );
}

function Core() {
  return (
    <>
      <circle r="54" fill="url(#a-bronze)" stroke="#ffe8b1" strokeWidth="2" />
      <circle r="49" fill="#143b4e" stroke="#522e24" strokeWidth="2" />
      <circle
        r="44"
        fill="none"
        stroke="#ffac3f"
        strokeWidth="5"
        strokeDasharray="4 4"
      />
      <circle r="37" fill="url(#a-glass)" stroke="#f5c176" strokeWidth="2" />
      {[-1, 0, 1].map((i) => (
        <g key={i} transform={`translate(${i * 20} ${-i * 6}) skewX(-13)`}>
          <path
            d="M-9 34Q-10-40 7-51L9 34Z"
            fill="#15293d"
            opacity=".7"
            transform="translate(7 9)"
          />
          <path
            d="M-9 34Q-10-40 7-51L9 34Z"
            fill="url(#a-stone)"
            stroke="#723d2b"
            strokeWidth="1.5"
          />
          <path d="M5-44L9 34H1Z" fill="#987052" />
          <path d="M-3 11V25" stroke="#f45820" strokeWidth="4" />
        </g>
      ))}
    </>
  );
}

function Landmarks() {
  return zones.map(({ id, x, z, radius }) => (
    <g
      key={id}
      transform={`translate(${x * atlasScale} ${z * atlasScale}) scale(${(radius * atlasScale) / 65})`}
    >
      <circle r="77" cx="5" cy="9" fill="#173b42" opacity=".45" />
      <circle r="77" fill="url(#a-stone)" stroke="#966337" strokeWidth="2" />
      <circle r="72" fill="url(#a-tile)" stroke="#cc7636" strokeWidth="2" />
      <circle r="65" cy="4" fill="#795436" stroke="#e9a45f" strokeWidth="2" />
      <circle r="64" fill="#234553" stroke="#643723" strokeWidth="2" />
      <circle
        r="60"
        fill="none"
        stroke="#ffb456"
        strokeDasharray="6 6"
        strokeWidth="4"
      />
      {steps(4).map((i) => (
        <use
          key={i}
          href="#a-rail"
          transform={`rotate(${45 + i * 90}) translate(65 0)`}
        />
      ))}
      {id === "core" && <Core />}
      {id === "desk" && <Pavilion />}
      {id === "lab" && <Laboratory />}
      {id === "sky" && <Observatory />}
      {id === "plaza" && (
        <>
          <circle
            r="55"
            fill="url(#a-grass)"
            stroke="#ffe8b1"
            strokeWidth="3"
          />
          {steps(7).map((i) => (
            <use
              key={i}
              transform={polar((i * 360) / 7, 37)}
              href="#a-tree"
              fill={i % 3 === 1 ? "url(#a-flame)" : "url(#a-green)"}
            />
          ))}
          <circle
            r="23"
            fill="url(#a-water)"
            stroke="#ffe8b1"
            strokeWidth="5"
          />
          <circle r="13" fill="none" stroke="#f8fff1" strokeWidth="2" />
          <use href="#a-lamp" />
        </>
      )}
    </g>
  ));
}

export default function AtlasArt() {
  return (
    <svg viewBox="0 0 1000 1000" width="100%" height="100%" aria-hidden="true">
      <Paint />
      <g transform="translate(500 500)" strokeLinejoin="round">
        <Sky />
        <Gardens />
        <Landmarks />
        <g
          transform={`translate(0 ${-elderRadius * atlasScale}) scale(${hubScale})`}
        >
          <ellipse cx="0" cy="7" rx="67" ry="40" fill="#68452660" />
          {steps(8).map((i) => (
            <use
              key={i}
              transform={polar(i * 45, 36)}
              href="#a-terrace"
              fill="url(#a-flame)"
            />
          ))}
        </g>
      </g>
    </svg>
  );
}
