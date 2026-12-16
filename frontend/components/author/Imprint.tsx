import { useId } from "react";

// Enamel, shadow, stone, reflected light
const finishes = [
  ["#23605c", "#051d22", "#e48445", "#97e7c4"],
  ["#325578", "#081628", "#4fc3bc", "#b6ddfe"],
  ["#385947", "#091e1a", "#e3aa48", "#c9e7a4"],
  ["#445077", "#15172c", "#df7962", "#e4c6ed"],
  ["#216071", "#061929", "#efa85e", "#8ce0ec"],
  ["#703f38", "#22161d", "#69bfad", "#ffd5a1"],
];

function point(radius: number, angle: number) {
  return [Math.sin(angle), -Math.cos(angle)]
    .map((n) => Math.round(n * radius * 10) / 10)
    .join(" ");
}

// Two offset rows of engine-turned cuts cross in the middle of the bezel.
function braid(count: number) {
  const step = (Math.PI * 2) / count;
  return Array.from({ length: count }, (_, i) => {
    const a = i * step;
    return `M${point(84, a - step)}Q${point(120, a)} ${point(84, a + step)}`;
  }).join("");
}

export default function Imprint({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  const id = useId();
  const key = name.normalize("NFC").trim().replace(/\s+/g, " ").toUpperCase();
  let seed = 2166136261;
  for (let i = 0; i < key.length; i++)
    seed = Math.imul(seed ^ key.charCodeAt(i), 16777619) >>> 0;
  const [face, shade, gem, glint] = finishes[seed % finishes.length];
  const words = key.match(/[\p{L}\p{N}]+/gu) ?? ["A"];
  const single = words.length === 1;
  const initials =
    Array.from(words[0])[0] +
    (single ? "" : Array.from(words[words.length - 1])[0]);
  const accented = /\p{M}/u.test(initials.normalize("NFD"));
  const teeth = 24 + 4 * ((seed >>> 8) % 5);
  const brass = `url(#${id}-brass)`;
  const ink = "#0a1017";
  const lettering = {
    fontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: (single ? 103 : 78) * (accented ? 0.82 : 1),
    fontWeight: 700,
    textAnchor: "middle" as const,
    textLength: single ? undefined : 104,
    lengthAdjust: "spacingAndGlyphs" as const,
    y: single ? 34 : 26,
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="-112 -112 224 224"
      width="100%"
      height="100%"
      fill="none"
    >
      <defs>
        <linearGradient id={`${id}-brass`} x1="0" y1="0" x2=".45" y2="1">
          <stop stopColor="#bf7b38" />
          <stop offset=".28" stopColor="#fff1bd" />
          <stop offset=".55" stopColor="#ca8a42" />
          <stop offset=".83" stopColor="#ffda8d" />
          <stop offset="1" stopColor="#9e6027" />
        </linearGradient>
        <radialGradient id={`${id}-enamel`} cx=".38" cy=".27" r=".71">
          <stop stopColor={face} />
          <stop offset="1" stopColor={shade} />
        </radialGradient>
      </defs>
      <circle cy="2" r="108" fill="#4e2a16" stroke={ink} strokeWidth="3" />
      <circle r="105" fill={shade} stroke={brass} strokeWidth="7" />
      {small ? (
        <circle
          r="94"
          stroke={gem}
          strokeWidth="6"
          strokeDasharray="3 7"
          pathLength={teeth * 10}
        />
      ) : (
        <>
          <circle
            r="105"
            stroke="#502e17"
            strokeWidth="3"
            strokeDasharray="1 3"
          />
          <circle r="101" stroke="#ffe6a5" />
          <path d={braid(teeth)} stroke={brass} strokeWidth="1.25" />
          <path
            d={braid(teeth)}
            transform={`rotate(${180 / teeth})`}
            stroke={glint}
            opacity=".5"
          />
          <circle r="84" stroke={brass} strokeWidth="3" />
          <circle r="80" stroke="#cf954b" strokeDasharray="1 3" />
          {[0, 90, 180, 270].map((angle) => (
            <g key={angle} transform={`rotate(${angle})`}>
              <path
                d="M-15-92L0-103 15-92 0-81Z"
                fill={ink}
                stroke={brass}
                strokeWidth="2"
              />
              <path d="M-9-92L0-99 9-92 0-85Z" fill={gem} />
              <path d="M-9-92L0-99 0-92Z" fill="#fff9db" opacity=".78" />
              <path d="M-9-92H9L0-85Z" fill={shade} opacity=".45" />
            </g>
          ))}
        </>
      )}
      <circle
        r={small ? 84 : 76}
        fill={`url(#${id}-enamel)`}
        stroke={brass}
        strokeWidth={small ? 4 : 1.5}
      />
      {!small && (
        <>
          <circle
            r="70"
            stroke={glint}
            strokeOpacity=".42"
            strokeDasharray="1 5"
            pathLength="432"
          />
          <path
            d="M-43-46Q-30-57-17-60M17-60Q30-57 43-46M-47 42Q-34 56-12 62M12 62Q34 56 47 42"
            stroke={brass}
            strokeWidth="1.5"
          />
          <path
            d="M-10-52l6-12M-3-52l6-12M4-52l6-12"
            stroke={gem}
            strokeWidth="4"
          />
          <path d="M-8 47H8L11 55 0 69-11 55Z" fill={brass} />
          <circle cy="55" r="2.6" fill={shade} />
          <path d="M0 55V69" stroke={shade} strokeWidth="1.5" />
        </>
      )}
      <text
        {...lettering}
        transform="translate(0 3)"
        fill={ink}
        stroke={ink}
        strokeWidth="3"
      >
        {initials}
      </text>
      <text {...lettering} fill={brass} stroke="#ffedb2" strokeWidth=".65">
        {initials}
      </text>
    </svg>
  );
}
