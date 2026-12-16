import "./sky-traffic.css";

export default function SkyTraffic() {
  return (
    <svg
      className="station-airship"
      viewBox="0 0 240 80"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="station-shell" x2="0" y2="1">
          <stop stopColor="#fff9de" />
          <stop offset=".32" stopColor="#ffe4bf" />
          <stop offset=".55" stopColor="#d7b7a3" />
          <stop offset=".76" stopColor="#968188" />
          <stop offset="1" stopColor="#625864" />
        </linearGradient>
        <linearGradient id="station-keel" x2=".1" y2="1">
          <stop stopColor="#ad7c61" />
          <stop offset=".52" stopColor="#403541" />
          <stop offset="1" stopColor="#725f5d" />
        </linearGradient>
        <radialGradient id="station-beacon">
          <stop stopColor="#fffce1" />
          <stop offset=".3" stopColor="#ffbf63" />
          <stop offset="1" stopColor="#ff6829" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g transform="rotate(-4 120 40)">
        {/* Swept tail and the far engine */}
        <path
          fill="url(#station-keel)"
          d="M32 42 11 6Q31 5 66 32L91 40 38 65 25 65 34 48Z"
        />
        <path fill="#ffe3bc" d="M14 6Q30 4 66 32L36 25Z" />
        <path fill="#493e49" d="M39 45 15 45V34L63 32Z" />
        <path fill="#ffc078" d="M15 35H19V44H15Z" />

        {/* Pressure hull, with reflected sky along the belly */}
        <path
          fill="url(#station-shell)"
          stroke="#796267"
          strokeWidth="1.5"
          d="M24 39C42 22 106 12 166 19 203 23 228 34 232 43 232 53 191 64 136 63 83 62 37 51 24 39Z"
        />
        <path fill="#fff2ce" d="M68 25Q163 3 221 34 159 10 68 25Z" />
        <path
          fill="url(#station-keel)"
          d="M42 46Q151 64 231 44 216 60 171 63L154 70 99 67 81 57Z"
        />
        <path fill="#c19782" d="M98 61 187 60 164 64 116 65Z" />
        <path
          fill="#483f4b"
          d="M95 40Q164 42 197 34L217 34 226 39Q200 48 98 45Z"
        />
        <path
          fill="none"
          stroke="#ffdf98"
          strokeWidth="3"
          strokeDasharray="5 4"
          d="M104 42Q155 44 190 39"
        />
        <path fill="#ffdbad" d="M193 33 215 32 218 34 194 36Z" />
        <path
          fill="#cb581d"
          d="M54 40 66 26 73 25 61 40ZM65 40 77 25 84 24 72 40ZM76 40 88 24 95 23 83 40Z"
        />

        {/* Near stabilizer and nacelle */}
        <path fill="#5a4850" d="M113 47 54 61 26 59 12 48 34 47Z" />
        <path fill="#efd0b0" d="M118 46 61 55 17 48 61 47Z" />
        <path fill="url(#station-keel)" d="M36 53Q75 51 91 58 83 67 36 65Z" />
        <path fill="#ffe6bd" d="M37 53Q80 50 91 58L45 57Z" />
        <ellipse cx="36" cy="59" rx="4" ry="6" fill="#ffb15b" />
        <circle
          className="station-airship-light"
          cx="15"
          cy="48"
          r="11"
          fill="url(#station-beacon)"
        />
      </g>
    </svg>
  );
}
