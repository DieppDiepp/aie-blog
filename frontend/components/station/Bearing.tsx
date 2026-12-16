import { useId } from "react";

export default function Bearing({ angle }: { angle: number }) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;

  // The chart extends past the square dial to fill wide preview slots.
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="-120 -120 240 240"
      style={{ display: "block", overflow: "hidden" }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${id}-sea`} gradientUnits="userSpaceOnUse" r="300">
          <stop stopColor="#398695" />
          <stop offset=".62" stopColor="#16465a" />
          <stop offset="1" stopColor="#0a2133" />
        </radialGradient>
        <linearGradient id={`${id}-brass`} x2=".62" y2="1">
          <stop stopColor="#b35f2c" />
          <stop offset=".19" stopColor="#fff3bb" />
          <stop offset=".4" stopColor="#e4a455" />
          <stop offset=".55" stopColor="#9f4b23" />
          <stop offset=".74" stopColor="#ffdb87" />
          <stop offset="1" stopColor="#ad5e2e" />
        </linearGradient>
        <radialGradient id={`${id}-dial`} cx=".43" cy=".38" r=".63">
          <stop stopColor="#206077" />
          <stop offset=".76" stopColor="#0b3044" />
          <stop offset="1" stopColor="#051927" />
        </radialGradient>
        <pattern
          id={`${id}-grid`}
          patternUnits="userSpaceOnUse"
          width="26"
          height="26"
          patternTransform="rotate(-15)"
        >
          <path
            d="M26 0H0V26"
            fill="none"
            stroke="#8ad5d1"
            strokeOpacity=".38"
          />
        </pattern>
        <path
          id={`${id}-coast`}
          d="M-360 32Q-278 65-262 16T-206-4Q-170 6-175-39T-145-75Q-113-66-129-133L-360-150Z M350-75Q287-85 274-36T226-5Q197-23 196 14T168 55Q126 54 142 83T108 133L350 150Z"
        />
        <path
          id={`${id}-spark`}
          d="M0-9 2-2 8 0 2 2 0 9-2 2-8 0-2-2Z"
          fill="#ffe2a3"
        />
        <g id={`${id}-ray`}>
          <path d="M0-60 11-14 0 0-11-14Z" fill="#386176" stroke="#dca764" />
          <path d="M0-60V0L-11-14Z" fill="#ffdc91" />
        </g>
      </defs>

      <rect x="-500" y="-500" width="1000" height="1000" fill={paint("sea")} />
      <g fill="#377573" stroke="#8ac7b5" strokeLinejoin="round">
        <use href={`#${id}-coast`} strokeWidth="25" strokeOpacity=".09" />
        <use href={`#${id}-coast`} strokeWidth="12" strokeOpacity=".17" />
        <use href={`#${id}-coast`} />
      </g>
      <rect x="-500" y="-500" width="1000" height="1000" fill={paint("grid")} />
      <path
        d="M-298 98Q-162 123-126 43T41-9Q151 16 168-53T291-81"
        fill="none"
        stroke="#ffcb76"
        strokeWidth="2"
        strokeDasharray="5 5"
      />
      <g fill="#fa6536" stroke="#ffeac0" strokeWidth="2">
        <circle cx="-126" cy="43" r="5" />
        <circle cx="168" cy="-53" r="5" />
      </g>
      <use href={`#${id}-spark`} x="-130" y="-52" />
      <use href={`#${id}-spark`} x="126" y="36" />
      <use href={`#${id}-spark`} x="230" y="-46" />
      <use href={`#${id}-spark`} x="-222" y="52" />

      <circle cy="6" r="107" fill="#061823" opacity=".52" />
      <circle cy="2" r="105" fill="#75351e" stroke="#401f16" strokeWidth="2" />
      <circle r="104" fill={paint("brass")} stroke="#ffdda0" strokeWidth="2" />
      <circle r="99" fill="none" stroke="#713616" />
      <circle r="95" fill={paint("dial")} stroke="#ffe5ac" strokeWidth="2" />
      <g fill="none" stroke="#fcd995" transform="rotate(-90)">
        <circle
          r="89"
          pathLength="360"
          strokeDasharray=".8 4.2"
          strokeDashoffset=".4"
          strokeWidth="5"
        />
        <circle
          r="87"
          pathLength="360"
          strokeDasharray="1.6 13.4"
          strokeDashoffset=".8"
          strokeWidth="10"
        />
        <circle r="62" opacity=".62" />
        <circle r="42" opacity=".45" strokeDasharray="2 3" />
      </g>
      <g
        fill="none"
        stroke="#fff2cf"
        strokeWidth="3.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {/* Bắc, Đông, Nam, Tây */}
        <path d="M-5-79H1C7-79 7-72 1-72C8-72 8-65 1-65H-5ZM-5-72H1" />
        <path d="M67-7H71C81-7 81 7 71 7H67ZM64 0H71" />
        <path d="M-5 79V65L5 79V65" />
        <path d="M-78-7H-66M-72-7V7" />
      </g>
      {[0, 90, 180, 270].map((turn) => (
        <g key={turn} transform={`rotate(${turn})`}>
          <use
            href={`#${id}-ray`}
            transform="rotate(45) scale(.74)"
            opacity=".74"
          />
          <use href={`#${id}-ray`} />
          <path
            d="M-3-71 0-77 3-71 0-65Z"
            transform="rotate(45)"
            fill="#ffca77"
          />
        </g>
      ))}
      <g transform={`rotate(${angle})`}>
        <path
          d="M0-63 13 0 0 57-13 0Z"
          fill="#061a26"
          stroke="#061a26"
          strokeWidth="5"
        />
        <path d="M0 55-12 0H12Z" fill="#fff7dd" />
        <path d="M0 55V0H12Z" fill="#8fb4bf" />
        <path
          d="M0-62 13 0H-13Z"
          fill="#ff6432"
          stroke="#ffdd9b"
          strokeWidth="1.8"
        />
        <path d="M0-57 11 0H0Z" fill="#c32c19" />
        <path d="M0-56-2-13H-8Z" fill="#ffb354" />
        <path d="M0-93 5-84H-5Z" fill="#ff5427" stroke="#ffe7a3" />
      </g>
      <circle r="11" fill={paint("brass")} stroke="#542e19" strokeWidth="2" />
      <circle r="6" fill="#12364a" stroke="#fff0bc" strokeWidth="2" />
      <circle cx="-1" cy="-2" r="2" fill="#b9f2ef" />
    </svg>
  );
}
