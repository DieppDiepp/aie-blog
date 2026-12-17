import { useRef, useState, type RefObject } from "react";
import { markdownEdit, tools, type Tool } from "./formatting";

type Draft = { title: string; body: string };
export default function Manuscript({
  value,
  ref,
  change,
  busy,
}: {
  value: Draft;
  ref: RefObject<HTMLTextAreaElement | null>;
  change: (draft: Draft) => void;
  busy: boolean;
}) {
  const [limit, setLimit] = useState(false);
  const composing = useRef(false);
  function format(tool: Tool) {
    const field = ref.current;
    if (!field || busy || composing.current) return;
    const body = field.value;
    const { from, to, insert, anchor, focus } = markdownEdit(
      body,
      field.selectionStart,
      field.selectionEnd,
      tool,
    );
    if (body.length + insert.length - (to - from) > field.maxLength) {
      setLimit(true);
      return;
    }
    setLimit(false);
    field.focus();
    field.setSelectionRange(from, to);
    // Use the native undo history where supported. Some browsers report
    // failure even when the text was inserted, so never apply it twice.
    if (
      !document.execCommand?.("insertText", false, insert) &&
      field.value === body
    ) {
      field.setRangeText(insert, from, to);
      change({ ...value, body: field.value });
    }
    field.setSelectionRange(anchor, focus);
  }
  return (
    <>
      <textarea
        className="desk-title"
        aria-label="Tiêu đề"
        rows={1}
        placeholder="Tiêu đề bài viết"
        maxLength={180}
        readOnly={busy}
        value={value.title}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            ref.current?.focus();
          }
        }}
        onChange={(e) =>
          change({ ...value, title: e.target.value.replace(/[\r\n]+/g, " ") })
        }
      />
      <div className="desk-format" role="group" aria-label="Định dạng Markdown">
        {tools.map((tool) => (
          <button
            key={tool.label}
            type="button"
            title={tool.label}
            aria-label={tool.label}
            disabled={busy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(tool)}
          >
            {tool.icon}
          </button>
        ))}
        <span>Markdown</span>
      </div>
      {limit && <p role="alert">Định dạng này vượt giới hạn 50.000 ký tự.</p>}
      <textarea
        ref={ref}
        className="desk-body"
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onBlur={() => {
          composing.current = false;
        }}
        aria-label="Nội dung"
        placeholder="Bắt đầu viết ở đây…"
        readOnly={busy}
        maxLength={50000}
        value={value.body}
        onChange={(e) => {
          setLimit(false);
          change({ ...value, body: e.target.value });
        }}
        onKeyDown={(e) => {
          if (
            !(e.ctrlKey || e.metaKey) ||
            e.altKey ||
            composing.current ||
            e.nativeEvent.isComposing
          )
            return;
          const key = e.key.toLowerCase();
          if (key === "b" || key === "i") {
            e.preventDefault();
            if (!e.repeat) format(tools[key === "b" ? 1 : 2]);
          }
        }}
      />
    </>
  );
}
