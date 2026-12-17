import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { Components } from "react-markdown";
import type { Draft } from "./draft-cache";
import Markdown from "./Markdown";
import "./proof.css";

type Jump = (offset: number) => void;
const EditSection = createContext<Jump | null | undefined>(undefined);

function Pen({ offset }: { offset?: number }) {
  const jump = useContext(EditSection);
  if (jump === undefined || offset === undefined) return null;
  return (
    <button
      type="button"
      className="proof-pen"
      title="Sửa mục này"
      aria-label="Sửa mục này"
      disabled={!jump}
      onClick={() => jump?.(offset)}
    >
      <svg
        aria-hidden
        width="17"
        height="17"
        viewBox="0 0 24 24"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.7"
        strokeLinejoin="round"
      >
        <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4M4 16l4 4" />
      </svg>
    </button>
  );
}

// Source positions come from the same GFM pass as publication. A fenced
// heading is plain code and repeated titles point at distinct source lines.
const blocks: Components = {
  h2: ({ node, ...props }) => (
    <h2 {...props} data-source={node?.position?.start.offset}>
      {props.children}
      <Pen offset={node?.position?.start.offset} />
    </h2>
  ),
  h3: ({ node, ...props }) => (
    <h3 {...props} data-source={node?.position?.start.offset}>
      {props.children}
      <Pen offset={node?.position?.start.offset} />
    </h3>
  ),
  p: ({ node, ...props }) => (
    <p {...props} data-source={node?.position?.start.offset} />
  ),
  li: ({ node, ...props }) => (
    <li {...props} data-source={node?.position?.start.offset} />
  ),
  pre: ({ node, ...props }) => (
    <pre {...props} data-source={node?.position?.start.offset} />
  ),
  table: ({ node, ...props }) => (
    <table {...props} data-source={node?.position?.start.offset} />
  ),
  a: ({ node, ...props }) => (
    <a {...props} target="_blank" rel="noopener noreferrer" />
  ),
};

const PrintedBody = memo(function PrintedBody({ body }: { body: string }) {
  return <Markdown text={body} components={blocks} />;
});

type Section = { label: string; heading: HTMLElement };
export default function Proof({
  value,
  source,
  jump,
  busy,
}: {
  value: Draft;
  source?: RefObject<HTMLTextAreaElement | null>;
  jump?: Jump;
  busy: boolean;
}) {
  const [printed, print] = useState(value.body);
  const [sections, setSections] = useState<Section[]>([]);
  const paper = useRef<HTMLDivElement>(null);
  const live = !!source;
  const body = live ? printed : value.body;
  // The source textarea normalizes CRLF. Match its UTF-16 offsets without
  // mutating the stored draft or sending the preview anywhere.
  const normalized = body.replace(/\r\n?/g, "\n");
  useEffect(() => {
    if (!live || printed === value.body) return;
    const timer = window.setTimeout(() => print(value.body), 300);
    return () => window.clearTimeout(timer);
  }, [value.body, live, printed]);
  useLayoutEffect(() => {
    const page = paper.current!;
    const headings = page.querySelectorAll<HTMLElement>(
      "h2[data-source],h3[data-source]",
    );
    setSections(
      Array.from(headings, (heading) => ({
        label: heading.textContent?.trim() || "Chưa đặt tên",
        heading,
      })),
    );
    const field = source?.current;
    if (
      !field ||
      field !== document.activeElement ||
      field.value !== normalized
    )
      return;
    // Only follow new input. Reading or navigating the proof must never
    // move the editor, and scrolling it by hand should stay possible.
    let target: HTMLElement | null = null;
    for (const block of page.querySelectorAll<HTMLElement>("[data-source]")) {
      if (Number(block.dataset.source) > field.selectionEnd) break;
      target = block;
    }
    if (!target) {
      page.scrollTop = 0;
      return;
    }
    const box = target.getBoundingClientRect();
    const frame = page.getBoundingClientRect();
    if (box.top < frame.top || box.bottom > frame.bottom) {
      page.scrollTop += box.top - frame.top - 32;
    }
  }, [normalized, source]);
  return (
    <section className="desk-proof" aria-label="Bản đọc">
      <header className="proof-bar">
        <span className="desk-tag">{live ? "Bản đọc" : "Xem trước"}</span>
        {sections.length > 0 && (
          <select
            aria-label="Mục lục bản đọc"
            value=""
            onChange={(e) => {
              if (e.target.value === "") return;
              const page = paper.current!;
              if (e.target.value === "top") {
                page.scrollTop = 0;
                page.focus({ preventScroll: true });
                return;
              }
              const { heading } = sections[Number(e.target.value)];
              page.scrollTop +=
                heading.getBoundingClientRect().top -
                page.getBoundingClientRect().top -
                16;
              heading.tabIndex = -1;
              heading.focus({ preventScroll: true });
            }}
          >
            <option value="" disabled>
              Mục lục · {sections.length}
            </option>
            <option value="top">Đầu bài</option>
            {sections.map(({ label, heading }, index) => (
              <option key={index} value={index}>
                {String(index + 1).padStart(2, "0")}{" "}
                {heading.tagName === "H3" ? "↳ " : ""}
                {label}
              </option>
            ))}
          </select>
        )}
      </header>
      <div
        className="desk-sheet"
        ref={paper}
        tabIndex={0}
        aria-label="Nội dung xem trước"
      >
        <h1>{value.title || "Chưa có tiêu đề"}</h1>
        <EditSection.Provider
          value={jump && (busy || body !== value.body ? null : jump)}
        >
          {body.trim() ? (
            <PrintedBody body={normalized} />
          ) : (
            <p className="desk-tip">
              Nội dung đã định dạng sẽ hiện ở đây khi bạn viết.
            </p>
          )}
        </EditSection.Provider>
      </div>
    </section>
  );
}
