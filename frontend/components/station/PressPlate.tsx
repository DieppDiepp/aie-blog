import { useId } from "react";

const finishes = {
  enamel: ["#fffef2", "#ffefd2", "#efd0a6", "#bc8658"],
  side: ["#c79460", "#956035", "#583623"],
  brass: [
    "#74370c",
    "#ffc264",
    "#fff5bf",
    "#d78b31",
    "#804014",
    "#ffce75",
    "#683411",
  ],
  iron: ["#191515", "#78695b", "#baa995", "#483831", "#231c19", "#654939"],
  copper: ["#ffad22", "#ff7212", "#ec4900", "#962c09"],
  ink: ["#18646e", "#65f9f4", "#14bcc6", "#025365", "#073541"],
  stock: ["#e2b980", "#fff7e1", "#fffff9", "#fff4d6"],
};

export default function PressPlate({ id }: { id: number }) {
  const scope = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const paint = (name: keyof typeof finishes | "shadow") =>
    `url(#press-${scope}-${name})`;
  const ivory = paint("enamel");
  const brass = paint("brass");
  const iron = paint("iron");
  const orange = paint("copper");
  const dark = "#38241a";

  return (
    <svg width="100%" height="100%" viewBox="0 0 530 424" aria-hidden="true">
      <defs>
        {Object.entries(finishes).map(([name, colors]) => (
          <linearGradient
            key={name}
            id={`press-${scope}-${name}`}
            x2="0"
            y2="1"
          >
            {colors.map((color, i) => (
              <stop
                key={i}
                offset={i / (colors.length - 1)}
                stopColor={color}
              />
            ))}
          </linearGradient>
        ))}
        <radialGradient id={`press-${scope}-shadow`}>
          <stop stopColor="#4f2408" stopOpacity=".66" />
          <stop offset=".65" stopColor="#a75109" stopOpacity=".26" />
          <stop offset="1" stopColor="#d07721" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse
        cx="258"
        cy="330"
        rx="258"
        ry="63"
        transform="rotate(-8 258 330)"
        fill={paint("shadow")}
      />
      <g
        transform="matrix(1 -.21 0 1 17 91)"
        stroke={dark}
        strokeWidth="2"
        strokeLinejoin="round"
      >
        {/* Cast bed and corner feet */}
        <path d="M35 283H330L454 239V282L330 326H35Z" fill={iron} />
        <path d="M29 272L154 228H460L335 272Z" fill={brass} />
        <path d="M335 272L460 228V268L335 312Z" fill={paint("side")} />
        <rect x="29" y="272" width="306" height="40" rx="5" fill={ivory} />
        <path d="M42 276H324" stroke="#fff" />
        {[40, 307].map((x) => (
          <g key={x}>
            <rect x={x} y="268" width="18" height="50" rx="4" fill={brass} />
            <rect
              x={x + 4}
              y="279"
              width="10"
              height="24"
              rx="2"
              fill={orange}
            />
          </g>
        ))}
        <path
          d="M80 301l9-16m0 16 9-16m0 16 9-16m0 16 9-16m0 16 9-16"
          strokeWidth="5"
        />
        <rect x="227" y="281" width="64" height="22" rx="4" fill={dark} />
        <text
          x="259"
          y="298"
          textAnchor="middle"
          fontFamily="monospace"
          fontSize="17"
          letterSpacing="3"
          fill="#ffe3a8"
          stroke="none"
        >
          {String(id).padStart(3, "0").slice(-3)}
        </text>

        {/* Paper magazine and registration spine */}
        <path d="M104 224L148 38H404L368 224Z" fill={iron} />
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${-10 * i} ${9 * i}) skewX(-13)`}>
            <rect
              x="178"
              y="7"
              width="205"
              height="169"
              rx="2"
              fill={i === 2 ? "#fffbed" : ivory}
              stroke="#a57242"
              strokeWidth="1.5"
            />
            {i === 2 && (
              <>
                <path d="M196 26H365M196 64H365" stroke="#ba8857" />
                <path
                  d="M200 56l9-22m3 22 9-22m3 22 9-22"
                  stroke="#fa5907"
                  strokeWidth="8"
                />
                <path d="M248 40H365M248 51H327" strokeWidth="5" />
                <path
                  d="M196 78H270M196 88H270M196 98H254M196 108H269"
                  stroke="#9e836a"
                  strokeWidth="3"
                />
                <path d="M285 76h80v38h-80z" fill="#26c6c8" stroke="none" />
                <path
                  d="M286 104l24-15 14 8 23-13 17 5"
                  stroke="#fffbed"
                  fill="none"
                  strokeWidth="4"
                />
              </>
            )}
          </g>
        ))}
        <path d="M97 149L128 35L144 27L161 34L132 149Z" fill={orange} />
        <path d="M113 134L138 42" stroke="#ffdd78" strokeWidth="4" />
        <path
          d="M121 56l36 3-5 18-36-3zM108 104l36 3-5 18-36-3z"
          fill={brass}
        />
        <path d="M111 143H367V236H111Z" fill={dark} />
        {[154, 204].map((y, i) => (
          <g key={y} transform={`translate(96 ${y})`}>
            <rect
              y="-24"
              width="271"
              height="48"
              rx="8"
              fill={i ? iron : paint("ink")}
            />
            <path d="M37-13H239" stroke="#fff" strokeOpacity=".6" />
            {[20, 241].map((x) => (
              <rect
                key={x}
                x={x}
                y="-25"
                width="12"
                height="50"
                rx="3"
                fill={brass}
              />
            ))}
          </g>
        ))}
        {/* Uprights, axle bearings and flywheel */}
        {[74, 346].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d="M0 123L57 103H94L37 123Z" fill="#fff1c6" />
            <path
              d={
                x === 74
                  ? "M37 123L94 103V129H37Z"
                  : "M37 123L94 103V209L108 229L51 249L37 224Z"
              }
              fill={paint("side")}
            />
            <path d="M0 123H37V224L51 249H-15L0 224Z" fill={ivory} />
            <rect x="5" y="130" width="27" height="95" rx="12" fill={orange} />
            {[154, 204].map((y) => (
              <g key={y} transform={`translate(18 ${y})`}>
                <circle r="15" fill={brass} />
                <circle r="8" fill={iron} />
                <path d="M-4 3L4-3" stroke="#ffdf91" />
              </g>
            ))}
            <path d="M-12 249h62v10h-62z" fill={iron} />
          </g>
        ))}
        <g transform="translate(428 174) skewY(-19) scale(.74 1)">
          <circle cx="-12" r="62" fill={iron} />
          <circle r="62" fill={brass} />
          <circle r="50" fill="#352721" />
          {Array.from({ length: 6 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${60 * i})`}
              d="M-9 0L-5-51H5L9 0Z"
              fill="#df9e46"
            />
          ))}
          <circle r="21" fill={orange} />
          <circle r="11" fill={brass} />
          <rect x="23" y="24" width="43" height="15" rx="7" fill={iron} />
          <circle cx="63" cy="31" r="7" fill={brass} />
        </g>

        {/* Finished sheet bends over the delivery tray */}
        <path d="M55 264H250L350 227V234L250 271H55Z" fill={iron} />
        <path
          d="M141 225H335L245 258Q234 262 234 279H40Q40 262 51 258Z"
          fill={paint("stock")}
          stroke="#966741"
        />
        <g transform="matrix(1 0 -2.7 1 146 232)" strokeWidth="3">
          <path d="M0 0h50v20H0Z" fill="#07b1bd" stroke="none" />
          <path d="M61 1H166M61 9H166M61 17H139" stroke="#72523b" />
        </g>
        <path d="M58 266H220" stroke="#ddc29c" />
      </g>
    </svg>
  );
}
