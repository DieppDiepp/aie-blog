import { useId } from "react";
import "./studio-light.css";

// Coordinates share the 1672 × 941 plate. The window mask puts the little
// survey craft behind the arch and leaves, even on a cropped portrait view.
export default function StudioLight() {
  const id = useId();
  const paint = (name: string) => "url(#" + id + name + ")";
  return (
    <svg
      className="studio-light"
      viewBox="0 0 1672 941"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={id + "sky"}>
          <path d="M836 211 846 163 899 161 942 143 974 154 1002 146 1000 137 1056 134 1069 114 1094 189Z" />
          <path d="M1108 53 1360 6H1640L1672 106 1451 144 1448 111 1432 125 1423 148 1415 137 1390 165 1151 195Q1140 120 1108 53Z" />
        </clipPath>
        <linearGradient id={id + "wake"}>
          <stop stopColor="#fff6cf" stopOpacity="0" />
          <stop offset="1" stopColor="#fff8da" stopOpacity=".89" />
        </linearGradient>
        <radialGradient id={id + "gold"}>
          <stop stopColor="#ffffe6" />
          <stop offset=".2" stopColor="#ffde78" stopOpacity=".74" />
          <stop offset="1" stopColor="#ff911a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "led"}>
          <stop stopColor="#fff" />
          <stop offset=".23" stopColor="#edffb1" />
          <stop offset=".47" stopColor="#c4ff55" stopOpacity=".55" />
          <stop offset="1" stopColor="#c8fe41" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={paint("sky")}>
        <g className="studio-light-flight">
          <g transform="rotate(-8)">
            <path
              d="M-112 -2 -19 -1 -19 0Z M-85 5 -20 2 -20 3Z"
              fill={paint("wake")}
            />
            <path
              d="M-14 1 -20 -9 -16 -9 -4 -3 9 -3Q16 -3 22 2L14 4 -13 3Z"
              fill="#33445d"
            />
            <path d="M-17 -6 -6 -3 11 -3Q18 -2 22 2H-7Z" fill="#ffebcf" />
            <path d="M6 -3Q14 -4 17 0L8 -1Z" fill="#375464" />
            <path d="M-14 1 -1 2 -9 7 -14 7 -9 4 -18 4Z" fill="#c7552c" />
            <path d="M-16 -7 -25 -17H-19L-6 -4Z" fill="#a04935" />
            <path d="M-18 -6 -24 -14 -18 -13 -12 -8Z" fill="#ffd8a5" />
            <ellipse cx="-17" cy="1" rx="7" ry="4" fill={paint("gold")} />
          </g>
        </g>
      </g>
      <g fill={paint("led")}>
        <g className="studio-light-sync">
          <circle cx="227" cy="233" r="6" />
          <circle cx="258" cy="308" r="5" />
          <circle cx="268" cy="345" r="5" />
          <circle cx="257" cy="372" r="6" />
          <circle cx="169" cy="522" r="5" />
        </g>
        <g className="studio-light-sync studio-light-echo">
          <circle cx="260" cy="253" r="6" />
          <circle cx="268" cy="314" r="5" />
          <circle cx="257" cy="341" r="5" />
          <circle cx="268" cy="366" r="6" />
          <circle cx="259" cy="510" r="6" />
        </g>
      </g>
      <g fill={paint("gold")}>
        <g className="studio-light-coil">
          <ellipse cx="551" cy="125" rx="72" ry="23" />
          <ellipse cx="553" cy="154" rx="24" ry="10" />
        </g>
        <g transform="rotate(16 1290 394)">
          <g className="studio-light-lamp">
            <ellipse cx="1290" cy="394" rx="101" ry="44" />
            <ellipse cx="1290" cy="456" rx="85" ry="137" opacity=".22" />
          </g>
        </g>
      </g>
      <g fill="none" strokeLinecap="round" strokeWidth="1.7">
        <path
          className="studio-light-link"
          stroke="#a5fff9"
          pathLength="100"
          d="M1066 375C1076 375 1071 392 1081 392L1110 395C1122 397 1114 368 1130 370"
        />
        <path
          className="studio-light-link studio-light-return"
          stroke="#ffda92"
          pathLength="100"
          d="M1175 393C1166 396 1171 421 1158 420L1127 417C1119 418 1129 445 1118 444"
        />
      </g>
    </svg>
  );
}
