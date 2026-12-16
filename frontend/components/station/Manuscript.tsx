import { useRef, useState } from "react";

const tools = [
  { label: "Đề mục", icon: "H2", prefix: "## ", block: true },
  { label: "In đậm", icon: "B", prefix: "**", suffix: "**" },
  { label: "In nghiêng", icon: "I", prefix: "*", suffix: "*" },
  { label: "Danh sách", icon: "• ≡", prefix: "- ", block: true },
  { label: "Trích dẫn", icon: "❞", prefix: "> ", block: true },
  {
    label: "Khối mã",
    icon: "</>",
    prefix: "```\n",
    suffix: "\n```",
    block: true,
  },
] as const;
type Draft = { title: string; body: string };
type Tool = { label: string; prefix: string; suffix?: string; block?: boolean };
export default function Manuscript({
  value,
  change,
  busy,
}: {
  value: Draft;
  change: (draft: Draft) => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [limit, setLimit] = useState(false);
  function format({ prefix, suffix = "", label, block }: Tool) {
    const field = ref.current;
    if (!field || busy) return;
    const start = field.selectionStart,
      end = field.selectionEnd;
    const body = field.value;
    if (block && start && body[start - 1] !== "\n") prefix = "\n" + prefix;
    if (block && end < body.length && body[end] !== "\n") suffix += "\n";
    const selected = body.slice(start, end) || label;
    const replacement = prefix + selected + suffix;
    if (body.length + replacement.length - (end - start) > field.maxLength) {
      setLimit(true);
      return;
    }
    setLimit(false);
    field.focus();
    // insertText groups the edit with the browser's native undo history.
    if (!document.execCommand?.("insertText", false, replacement)) {
      field.setRangeText(replacement, start, end);
      change({ ...value, body: field.value });
    }
    field.setSelectionRange(
      start + prefix.length,
      start + prefix.length + selected.length,
    );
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
            e.nativeEvent.isComposing
          )
            return;
          const key = e.key.toLowerCase();
          if (key === "b" || key === "i") {
            e.preventDefault();
            format(tools[key === "b" ? 1 : 2]);
          }
        }}
      />
    </>
  );
}
