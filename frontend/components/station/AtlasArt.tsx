import { zones } from "./zones";

const steps = (count: number) => Array.from({ length: count }, (_, i) => i);
const polar = (angle: number, radius: number) =>
  `rotate(${angle}) translate(${radius} 0) rotate(${-angle})`;

// The coordinate system below is centred on the core. One world unit is 17 px.
const pigments = {
  sky: ["#a1e4e2", "#579da9", "#38758a"],
  stone: ["#fffde9", "#f4e3c4", "#ccae88"],
  marble: ["#f1f6ed", "#c0dee1", "#87afb6"],
  bronze: ["#ffe4a0", "#e88d46", "#8a4130"],
  glass: ["#dcfcfb", "#51afbc", "#1b435d"],
  water: ["#aff5dd", "#44c6c4", "#277987"],
  grass: ["#dfdb78", "#8bb75e", "#39785e"],
  green: ["#dce976", "#72aa49", "#205850"],
  pine: ["#92cf7a", "#419462", "#164647"],
  flame: ["#ffcf58", "#fa6c31", "#af3730"],
  cloud: ["#fffae1", "#daeddf", "#83c2ce"],
};

function Paint() {
  return (
    <defs>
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
      <g id="a-bridge">
        <path
          d="M110-20H171V20H110"
          fill="#143c41"
          opacity=".42"
          transform="translate(6 8)"
        />
        <path
          d="M89-21H211V21H89"
          fill="url(#a-stone)"
          stroke="#94633d"
          strokeWidth="2"
        />
        <path
          d="M93 0H207"
          stroke="#ad8965"
          strokeDasharray="1 10"
          strokeWidth="33"
          opacity=".47"
        />
        <path d="M93-17H209M93 17H209" stroke="#ce7334" strokeWidth="3" />
        <path d="M93-19H209M93 19H209" stroke="#ffffdf" strokeWidth="1.5" />
        {[-17, 17].map((y) =>
          [110, 181].map((x) => <use key={x} href="#a-lamp" x={x} y={y} />),
        )}
      </g>
    </defs>
  );
}

function Sky() {
  return (
    <>
      <rect width="1000" height="1000" x="-500" y="-500" fill="url(#a-sky)" />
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

function Gardens() {
  return (
    <>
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
        <circle r="408" fill="url(#a-stone)" stroke="#835030" strokeWidth="4" />
        <circle r="405" fill="url(#a-tile)" stroke="#fffcdf" strokeWidth="4" />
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
      <circle r="310" fill="url(#a-marble)" stroke="#a47043" strokeWidth="5" />
      <circle r="307" fill="url(#a-mosaic)" stroke="#fff5cf" strokeWidth="3" />
      <circle r="298" fill="none" stroke="#658d92" strokeWidth="2" />
      <circle r="162" fill="none" stroke="#658d92" strokeWidth="2" />
      <circle r="124" fill="none" stroke="#ffffef" strokeWidth="2" />
      {steps(4).map((i) => (
        <g key={i} transform={`rotate(${i * 90})`}>
          <path
            d="M-92-295Q-75-216-13-223C37-230 26-282 95-294Q9-326-92-295Z"
            fill="url(#a-grass)"
            stroke="#f6deae"
            strokeWidth="5"
          />
          <use href="#a-grove" fill="url(#a-pine)" x="-44" y="-271" />
          <use
            href="#a-tree"
            fill={i % 2 ? "url(#a-green)" : "url(#a-flame)"}
            x="39"
            y="-279"
          />
          <path
            d="M-54-190Q0-206 54-190"
            fill="none"
            stroke="#bb7744"
            strokeWidth="3"
          />
        </g>
      ))}
      <circle
        r="191"
        stroke="#19535a"
        strokeWidth="40"
        fill="none"
        cy="5"
        opacity=".5"
      />
      <circle r="191" stroke="#9e6739" strokeWidth="39" fill="none" />
      <circle r="191" stroke="url(#a-stone)" strokeWidth="35" fill="none" />
      <circle r="191" stroke="url(#a-tile)" strokeWidth="33" fill="none" />
      <circle r="191" stroke="#b57a3c" strokeWidth="2" fill="none" />
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path
            d="M193-14H323V14H193Z"
            fill="url(#a-stone)"
            stroke="#b57a3c"
            strokeWidth="2"
          />
          <path
            d="M204 0H309"
            stroke="#ab7953"
            strokeWidth="24"
            strokeDasharray="1 9"
            opacity=".5"
          />
          <use href="#a-lamp" x="192" y="0" />
        </g>
      ))}
      <circle r="112" cy="6" fill="#15545b" opacity=".6" />
      <circle r="112" fill="url(#a-stone)" stroke="#a86937" strokeWidth="3" />
      <circle r="108" fill="url(#a-tile)" stroke="#fff8d0" strokeWidth="2" />
      {[
        -90,
        90,
        ...zones
          .filter((z) => z.id !== "core")
          .map((z) => (Math.atan2(z.z, z.x) * 180) / Math.PI),
      ].map((angle) => (
        <use key={angle} href="#a-bridge" transform={`rotate(${angle})`} />
      ))}
      {[-146, -111, -65, -43, -9, 12, 46, 65, 115, 136, 166, 193].map(
        (angle, i) => (
          <use
            key={angle}
            href="#a-grove"
            transform={`${polar(angle, 209)} scale(.76)`}
            fill={i % 3 === 0 ? "url(#a-flame)" : "url(#a-green)"}
          />
        ),
      )}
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
      transform={`translate(${x * 17} ${z * 17}) scale(${(radius * 17) / 65})`}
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
        <g transform="translate(0 -400)">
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
