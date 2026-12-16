export const tools = [
  { key: "heading", label: "Đề mục", icon: "H2" },
  { key: "bold", label: "In đậm", icon: "B" },
  { key: "italic", label: "In nghiêng", icon: "I" },
  { key: "list", label: "Danh sách", icon: "• ≡" },
  { key: "quote", label: "Trích dẫn", icon: "❞" },
  { key: "code", label: "Khối mã", icon: "</>" },
] as const;
export type Tool = (typeof tools)[number];

// Offsets use UTF-16, just like HTMLTextAreaElement. One replacement keeps
// the entire command (including removal of delimiters) in one undo step.
export function markdownEdit(
  body: string,
  start: number,
  end: number,
  tool: Tool,
) {
  const { key, label } = tool;
  function replace(
    from: number,
    to: number,
    text: string,
    before = "",
    after = "",
  ) {
    const anchor = from + before.length;
    return {
      from,
      to,
      insert: before + text + after,
      anchor,
      focus: anchor + text.length,
    };
  }
  const selection = body.slice(start, end);
  if (key === "bold" || key === "italic") {
    const mark = key === "bold" ? 2 : 1;
    let text = selection.trim();
    if (!text) {
      const wrap = "*".repeat(mark);
      return replace(end, end, label, wrap, wrap);
    }
    start += selection.length - selection.trimStart().length;
    end = start + text.length;
    // Accept both selecting **text** and selecting only the text inside it.
    const inner = /^(\*{1,3})([^\s*](?:[\s\S]*[^\s*])?)\1$/.exec(text);
    const left = /\*+$/.exec(body.slice(Math.max(0, start - 4), start))?.[0];
    const right = /^\*+/.exec(body.slice(end, end + 4))?.[0];
    let width = 0;
    if (inner && body[start - 1] !== "\\" && !inner[2].includes(inner[1])) {
      width = inner[1].length;
      text = inner[2];
    }
    if (
      left &&
      left === right &&
      left.length + width <= 3 &&
      body[start - left.length - 1] !== "\\" &&
      !text.includes(left)
    ) {
      width += left.length;
      start -= left.length;
      end += left.length;
    }
    // One star denotes emphasis and two denote strong. Three carries both.
    const wrap = "*".repeat(width ^ mark);
    return replace(start, end, text, wrap, wrap);
  }

  if (key === "code") {
    const text = selection || label;
    let length = 3;
    for (const run of text.matchAll(/`+/g))
      length = Math.max(length, run[0].length + 1);
    const fence = "`".repeat(length);
    const before = start && body[start - 1] !== "\n" ? "\n" : "";
    const after = end < body.length && body[end] !== "\n" ? "\n" : "";
    const close = text.endsWith("\n") ? fence : "\n" + fence;
    return replace(start, end, text, before + fence + "\n", close + after);
  }

  // Operate on the selected lines. A selection ending just after a newline
  // must not include the first line of the following paragraph.
  const from = start ? body.lastIndexOf("\n", start - 1) + 1 : 0;
  const stop = body.indexOf("\n", selection.endsWith("\n") ? end - 1 : end);
  const to = stop === -1 ? body.length : stop;
  const prefix = key === "list" ? "- " : key === "quote" ? "> " : "## ";
  if (from === to) return replace(from, to, label, prefix);
  const marker =
    key === "list" ? /^[-+*][ \t]/ : key === "quote" ? /^>[ \t]?/ : /^##[ \t]/;
  const lines = body.slice(from, to).split("\n");
  const remove = lines.every(
    (line) => !line.trim() || marker.test(line.trimStart()),
  );
  const changed = lines
    .map((line) => {
      const content = line.trimStart();
      if (!content) return line;
      const indent = line.slice(0, line.length - content.length);
      if (remove) return indent + content.replace(marker, "");
      if (marker.test(content)) return line;
      return (
        indent +
        prefix +
        (key === "heading" ? content.replace(/^#{1,6}[ \t]+/, "") : content)
      );
    })
    .join("\n");
  const edit = replace(from, to, changed);
  if (start === end) {
    const caret = Math.max(from, start + changed.length - (to - from));
    edit.anchor = edit.focus = caret;
  }
  return edit;
}
