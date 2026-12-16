const test = require("node:test");
const assert = require("node:assert/strict");
const { markdownEdit, tools } = require("./.compiled/formatting.js");

function apply(key, body, start = 0, end = body.length) {
  const edit = markdownEdit(
    body,
    start,
    end,
    tools.find((t) => t.key === key),
  );
  const { from, to, insert, anchor, focus } = edit;
  assert.ok(0 <= from && from <= to && to <= body.length);
  assert.ok(from <= anchor && anchor <= focus && focus <= from + insert.length);
  const next = body.slice(0, from) + insert + body.slice(to);
  return {
    next,
    selected: next.slice(anchor, focus),
    again: (k) => apply(k, next, anchor, focus),
  };
}

test("strong and emphasis toggle independently without eating spaces or splitting emoji", () => {
  const original = "🍂  Dữ liệu  🌼";
  const bold = apply("bold", original, 2, original.length - 2);
  assert.equal(bold.next, "🍂  **Dữ liệu**  🌼");
  assert.equal(bold.selected, "Dữ liệu");
  assert.equal(bold.again("bold").next, original);
  const both = bold.again("italic");
  assert.equal(both.next, "🍂  ***Dữ liệu***  🌼");
  assert.equal(both.again("bold").next, "🍂  *Dữ liệu*  🌼");
  assert.equal(both.again("italic").next, bold.next);
  assert.equal(apply("italic", "***ví dụ***").next, "**ví dụ**");
  assert.equal(apply("bold", "**một *từ* khác**").next, "một *từ* khác");
  assert.equal(apply("bold", "X ***a*** Y", 4, 7).next, "X *a* Y");
});

test("list and quote operate on touched lines, leaving blanks and the next paragraph alone", () => {
  const body = "Một\n  Hai\n\nBa\nBốn";
  const result = apply("list", body, 1, body.indexOf("Bốn"));
  assert.equal(result.next, "- Một\n  - Hai\n\n- Ba\nBốn");
  assert.equal(result.again("list").next, body);
  assert.equal(apply("list", "- X\nY").next, "- X\n- Y");
  assert.equal(apply("quote", "A\nB").next, "> A\n> B");
  assert.equal(apply("quote", "> A\n> B").next, "A\nB");
  assert.equal(apply("heading", "### Đề mục").next, "## Đề mục");
  assert.equal(apply("heading", "## Đề mục").next, "Đề mục");
  assert.equal(apply("quote", "Đầu\nNội dung", 6, 6).next, "Đầu\n> Nội dung");
});

test("an empty selection selects the inserted example and code blocks protect literal fences", () => {
  for (const tool of tools)
    assert.equal(apply(tool.key, "").selected, tool.label);
  const snippet = "const a = `text`;\n```\n````";
  const code = apply("code", "abc" + snippet + "def", 3, 3 + snippet.length);
  assert.equal(code.next, "abc\n`````\n" + snippet + "\n`````\ndef");
  assert.equal(code.selected, snippet);
  assert.equal(apply("code", "abc\nxyz", 0, 4).next, "```\nabc\n```\nxyz");
});
