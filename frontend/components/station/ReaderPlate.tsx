import { spines } from "./zones";

// Each drawing is engraved in the same 230 × 180 area on the sloping pane.
function Schematic({ title }: { title: string }) {
  switch (title) {
    case "STORAGE":
      return (
        <>
          {[101, 67, 33].map((y) => (
            <g key={y} transform={`translate(115 ${y})`}>
              <path d="M-58 0v29a58 19 0 0 0 116 0V0" fill="#914406" />
              <ellipse rx="58" ry="19" fill="#ac5812" />
              <path
                d="M-58 23a58 19 0 0 0 116 0M-47 16v14m5-12v14m5-12v14m5-13v14"
                strokeWidth=".8"
              />
              <circle cx="34" cy="25" r="3" fill="#fff9be" />
              <circle cx="44" cy="21" r="2" />
            </g>
          ))}
          <path d="M86 33l29-10 29 10-29 10zM115 43V33l15-5M100 28l15 5" />
        </>
      );
    case "DNS + TLS":
      return (
        <>
          <circle cx="103" cy="78" r="61" />
          <g strokeWidth="1.1" transform="rotate(-17 103 78)">
            <ellipse cx="103" cy="78" rx="32" ry="61" />
            <ellipse cx="103" cy="78" rx="61" ry="17" />
            <path d="M103 17v122M49 49q54 28 108 0M49 107q54-28 108 0" />
            <circle cx="72" cy="60" r="4" fill="#fff" />
            <circle cx="134" cy="93" r="4" fill="#fff" />
          </g>
          <path
            d="M132 110V87a22 22 0 0 1 44 0v16l-9 3V87a13 13 0 0 0-26 0v23Z"
            fill="#994600"
          />
          <path d="M120 104l54-11 14 8v46l-54 12-14-9z" fill="#964400" />
          <path d="M120 104l14 9 54-12M134 113v46M124 112v33" />
          <path d="M158 133a5 5 0 1 1 5-1l2 8-9 2z" fill="#fff" />
        </>
      );
    case "TUNNEL":
      return (
        <>
          <path d="M135 78H80a20 20 0 0 1-2-40 31 31 0 0 1 60-3 23 23 0 1 1 12 43Z" />
          <path
            d="M65 54a14 14 0 0 1 18-10 24 24 0 0 1 47-9m14 5q20-3 22 16"
            strokeWidth="1"
          />
          <path d="M49 95l106-39a26 32-23 0 1 25 60L76 155" fill="#984805" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <ellipse
              key={i}
              transform={`translate(${63 + i * 20} ${125 - i * 7.5}) rotate(-23)`}
              rx="24"
              ry="32"
              strokeWidth={i ? 1 : 2}
            />
          ))}
          <ellipse transform="translate(63 125) rotate(-23)" rx="18" ry="26" />
          <path d="M19 142l146-54m-17-5 17 5-9 14" strokeWidth="3" />
        </>
      );
    default:
      return (
        <>
          <path
            d="M40 90c0-29 14-46 35-46 32 0 53 87 83 87 23 0 34-25 34-48s-12-44-34-44c-36 0-53 97-84 97-22 0-34-22-34-46Z"
            strokeDasharray="4 4"
          />
          {[
            [41, 89],
            [116, 87],
            [191, 83],
          ].map(([x, y], i) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path d="M-27-17 0-31 27-17V15L0 30-27 15Z" fill="#964907" />
              <path d="M-27-17 0-3 27-17M0-3V30M-21-17 0-27 20-17 0-7Z" />
              <path
                d={
                  [
                    "M-18-4l-5 4 5 8m7-9 5 9-5 3",
                    "M-22 0l6 9 10-10",
                    "M-21 5l7-8 7 15-7-6-7-1m7 1v9",
                  ][i]
                }
                strokeWidth="2.5"
              />
              <path d="M5 8l16-8M5 14l16-8M5 20l16-8" strokeWidth=".9" />
            </g>
          ))}
          <path d="m86 43 4 9-10-1m66 74-4-9 10 1m-72 10 10-1-4 9m59-88 4 9-10-1" />
        </>
      );
  }
}

const finishes = {
  brass: ["#34180c", "#b26827", "#fff1bf", "#7e3912", "#27130b", "#d98c24"],
  shell: ["#fff7de", "#f0d3b0", "#c59974", "#ffe8c9"],
  edge: ["#572308", "#ff9c00", "#fffbd2", "#ffbf23", "#833900"],
};

export default function ReaderPlate({
  slug,
  number,
}: {
  slug: string;
  number: string;
}) {
  const title = spines[slug] ?? "AIE";
  const id = (name: string) => `rp${number}${name}`;
  const paint = (name: string) => `url(#${id(name)})`;
  const brass = paint("brass"),
    shell = paint("shell"),
    edge = paint("edge");
  const pane = "M229 116l14-17 267-43q16-2 16 14v308l-12 16-270 11-15-14Z";

  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="100%"
      viewBox="0 0 640 512"
      strokeLinejoin="round"
    >
      <defs>
        {Object.entries(finishes).map(([key, colors]) => (
          <linearGradient
            key={key}
            id={id(key)}
            y2={key === "shell" ? ".45" : "0"}
          >
            {colors.map((color, i) => (
              <stop
                key={color}
                offset={i / (colors.length - 1)}
                stopColor={color}
              />
            ))}
          </linearGradient>
        ))}
        <radialGradient id={id("glass")} r=".69">
          <stop stopColor="#703306" />
          <stop offset=".61" stopColor="#994805" />
          <stop offset=".87" stopColor="#e37d00" />
          <stop offset="1" stopColor="#fff182" />
        </radialGradient>
        <radialGradient id={id("light")}>
          <stop stopColor="#fffde4" />
          <stop offset=".18" stopColor="#ffdc39" />
          <stop offset="1" stopColor="#ff8600" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("shade")}>
          <stop stopColor="#331500" />
          <stop offset=".63" stopColor="#853902" stopOpacity=".57" />
          <stop offset="1" stopColor="#bb6515" stopOpacity="0" />
        </radialGradient>
        <g id={id("bolt")}>
          <circle r="5" fill="#d6a97a" stroke="#fff6d5" />
          <path d="M-3-1l3-2 3 2v3L0 3l-3-1Z" fill="#381809" />
          <path d="M-2 1l4-2" stroke="#d4ac78" />
        </g>
        <g id={id("joint")} stroke="#421d0f">
          <rect width="36" height="41" rx="5" fill={brass} />
          <path d="M0 18h36v5H0z" fill="#311409" />
          <path d="M2 3h31M2 24h31M2 38h31" stroke="#ffdf91" />
          <circle cx="29" cy="11" r="2" fill="#361907" />
        </g>
        <path
          id={id("mark")}
          d="M0 0h7l-11 18h-7zm11 0h7L7 18H0zm11 0h7L18 18h-7z"
          fill="#e9620a"
        />
        <g id={id("clamp")} stroke="#481f0d">
          <path d="M0 6l30-6 74 11 5 13v67l-16 15H28L0 75Z" fill="#362116" />
          <path d="M51 13h38v88H51Z" fill={brass} />
          <path d="M27 7l66 9 7 8v9H28zm1 79h72v12l-15 6H32Z" fill={shell} />
          <path
            d="M-15 13 6 2h41L30 14v22l32 6v48l-39 5-27-17-12-31Z"
            fill={shell}
          />
          <path
            d="M-15 14h44v24l-44-9M-4 78l27 16-5-55"
            fill="#b69070"
            stroke="#a87654"
          />
          <path d="M0 29l1-12 12 1-1 14M-7 57l20 7 4 18-17-9Z" fill="#392214" />
          <rect
            x="36"
            y="47"
            width="29"
            height="38"
            rx="5"
            fill="#f67609"
            strokeWidth="2"
          />
          <path d="M42 52h16M42 56v23" stroke="#ffbf5a" />
          <path d="M53 53h5m-5 26h5" strokeWidth="3" />
          <path
            d="M28 14 44 3H8M32 36l29 6M66 87h29"
            fill="none"
            stroke="#fff9e8"
            strokeWidth="2"
          />
          <path
            d="M70 34v51m19-51v51M68 39h23M68 80h23"
            stroke="#663013"
            strokeWidth="2"
          />
          <path
            d="M73 42h3v35h-3zM75 88v9"
            fill="#fff1bf"
            stroke="none"
            opacity=".65"
          />
          <path
            d="M32 28h58l6 5H32zM33 98h56l9-9v9l-15 5H34z"
            fill="#4e3020"
            opacity=".55"
          />
          <path
            d="M-4 60l5 12m0-10 5 12m-1-10 5 12m-1-11 5 12"
            stroke="#b18259"
          />
          <use href={`#${id("bolt")}`} x="48" y="21" />
        </g>
      </defs>

      <g transform="rotate(-3 319 462)">
        <ellipse cx="298" cy="460" rx="310" ry="42" fill={paint("shade")} />
        <ellipse cx="343" cy="470" rx="248" ry="20" fill={paint("shade")} />
        <ellipse cx="120" cy="439" rx="151" ry="23" fill={paint("light")} />
      </g>

      {/* The open shell and two leaves of amber glass behind the index. */}
      <g stroke="#532407">
        <path d="M530 338h48l-26 49-37 12Z" fill={brass} />
        <path d="M537 345h24l-15 30-20 6Z" fill={edge} />
        <path d="M469 151 604 87l-31 245-52 60Z" fill={edge} />
        <path
          d="M521 142l74-43-9 18-61 30M529 329l32-100-12 94-22 45"
          fill="#582302"
          opacity=".72"
        />
        <path d="M602 86l18 14-21 199-17 49-44 13 23-185Z" fill={shell} />
        <path
          d="M554 334l24-9 22-48m-40 59 15-5 7 17M613 109l-16 132"
          stroke="#af815a"
          fill="none"
        />
        <path
          d="M602 86l-32 98-26 169 35-4m-9-165-10-9"
          fill="none"
          stroke="#fff1cf"
          strokeWidth="3"
        />
        <path d="M207 45 180 346l-39-12-22-36V125l30-53 45-36Z" fill={brass} />
        <path
          d="M194 36l-48 89 2 182 32 39-39-12-22-36V125l30-53Z"
          fill={shell}
        />
        <path
          d="M121 126l25-8 43-78m-39 103v152l31 42"
          stroke="#fff9e6"
          strokeWidth="3"
          fill="none"
        />
        <rect x="154" y="162" width="9" height="110" rx="4" fill={edge} />
        <path
          d="M121 295l15 5 10 22h10l13 20-29-10ZM122 122l15-9 20-37-8-3Z"
          fill="#be8e5f"
          stroke="none"
        />
        <path d="M168 134h26v9h-26zm0 183h26v9h-26z" fill={brass} />
        <path d="M164 126h12v25h-12zm0 183h12v25h-12z" fill={shell} />
      </g>
      <use href={`#${id("bolt")}`} x="170" y="138" />
      <use href={`#${id("bolt")}`} x="170" y="321" />
      <use href={`#${id("bolt")}`} x="592" y="296" />
      <use href={`#${id("bolt")}`} x="607" y="109" />
      <use
        href={`#${id("mark")}`}
        transform="translate(588 176) rotate(9) scale(.77 1)"
      />
      <g stroke="#ffbb18" strokeWidth="3" fill="#c87104" fillOpacity=".68">
        <path d="M193 108 313 24l13 4v283L196 393Z" />
        <path d="M206 99 384 35l14 9v304l-191 51Z" />
      </g>
      <path d="M197 120l119-89m-96 84 166-74" stroke="#fff2ad" />
      <path d="M190 127l18-23 23 8v288h-52Z" fill={brass} stroke="#411e09" />
      <rect
        x="194"
        y="109"
        width="24"
        height="308"
        rx="8"
        fill={brass}
        stroke="#301808"
        strokeWidth="3"
      />
      <path d="M205 229v38" stroke="#ffa600" strokeWidth="6" />
      <path d="M205 232v32" stroke="#fff8ba" strokeWidth="2" />
      {[148, 298].map((y) => (
        <use key={y} href={`#${id("joint")}`} x="188" y={y} />
      ))}
      <g transform="translate(549 206) rotate(9) scale(.55 .75)">
        <use href={`#${id("joint")}`} />
        <use href={`#${id("joint")}`} y="133" />
      </g>

      <path d={pane} fill={paint("glass")} stroke="#ff9c00" strokeWidth="5" />
      <path d={pane} fill="none" stroke="#fffac2" strokeWidth="1.5" />
      <path
        d="M237 122l11-17 255-41 15 12v298l-11 12-259 12-11-14Z"
        stroke="#ffbd25"
        fill="none"
      />
      <path
        d="M247 120 483 74l-15 11-210 44zM501 75l-19 279-31 27 30-265ZM249 348l16-201-18 2Z"
        fill="#ffdb78"
        opacity=".13"
      />
      <path
        d="M238 130l20-17 23-3-16 13ZM415 85l22-5-10 8-22 4ZM509 80v22l-5 8V86ZM489 185l26-7v8l-26 7ZM241 360l55-5-7 7-46 3Z"
        fill="#ffc64c"
        opacity=".25"
      />
      <path
        d="M243 381h27l9 8 145-6 11-9 71-2M258 104l-9 20-14 6m262-64 6 16 16 3"
        fill="none"
        stroke="#ffe488"
      />
      <path
        d="M235 155v46m0 11v5m0 8v20M523 122v37m0 73v11m0 8v25M403 393l75-3"
        stroke="#ffeb7c"
        strokeWidth="4"
      />
      <g fill={paint("light")}>
        <ellipse cx="245" cy="101" rx="50" ry="13" />
        <ellipse cx="523" cy="134" rx="17" ry="58" />
        <ellipse cx="353" cy="394" rx="139" ry="27" />
        <ellipse cx="484" cy="389" rx="68" ry="23" />
      </g>
      <g
        fill="#fffbee"
        transform="matrix(1 -.124 0 1 265 138)"
        fontFamily="Arial, sans-serif"
        fontWeight="bold"
      >
        <text fontSize="18">AIE / {number}</text>
        <path d="M0 7h233" stroke="#fff2b7" />
        <text y="48" fontSize="37" letterSpacing="-1">
          {title}
        </text>
      </g>
      <g
        transform="matrix(1 -.07 0 1 260 205)"
        fill="none"
        stroke="#fff8dd"
        strokeWidth="1.75"
        strokeLinecap="round"
      >
        <g strokeWidth="1">
          <path
            d="M38 149l81-25 84 25-82 25zM61 157l84-25m-54 33 83-25m-28 26-81-25m106 17-81-25"
            opacity=".55"
          />
          <path d="M-7 54H5l5-5V24l6-6h29M189 21h18l8 7v69l6 6h6" />
          <circle cx="45" cy="18" r="2.5" />
          <circle cx="215" cy="72" r="2.5" />
          <circle cx="189" cy="21" r="2.5" />
        </g>
        <Schematic title={title} />
      </g>

      <g transform="matrix(1 -.046 0 1 185 409)" stroke="#532308">
        <rect width="380" height="78" rx="13" fill="#342013" />
        <rect width="370" height="68" rx="12" fill={edge} />
        <path d="M64 17h281v46H64Z" fill={shell} />
        <path
          d="M96 4h72v9H96Z"
          fill="#fff6bf"
          stroke="#ef8a04"
          strokeWidth="3"
        />
        <path d="M156 54l18-30h91l7 7-15 23Z" fill="#f2d2ae" />
        <path d="M78 18h259M173 26h89" stroke="#fffbe6" strokeWidth="2" />
        <path
          d="M276 49l8-13m-2 13 8-13m-2 13 8-13m-2 13 8-13m-2 13 8-13m-2 13 8-13"
          strokeWidth="4"
        />
        <use href={`#${id("mark")}`} x="208" y="30" stroke="none" />
        <use href={`#${id("bolt")}`} x="103" y="50" />
        <use href={`#${id("bolt")}`} x="321" y="27" />
      </g>
      <use
        href={`#${id("clamp")}`}
        transform="translate(101 357) scale(1.35 1.25)"
      />
      <use
        href={`#${id("clamp")}`}
        transform="translate(580 366) scale(-.78 .98)"
      />
    </svg>
  );
}
