const test = require("node:test");
const assert = require("node:assert/strict");
const {
  advanceLog,
  parseLog,
  readingPercent,
  captureAnchor,
  locateBlock,
  anchorOffset,
  limit,
} = require("./.compiled/reading-data.js");
const mark = {
  slug: "hoc-docker-qua-du-an-web-that",
  block: 5,
  fraction: 0.2,
  fingerprint: 123,
  at: 2400,
  percent: 36,
};
const input = (marks) => JSON.stringify({ enabled: true, marks });

test("reading log accepts only bounded public IDs, positions and percentages", () => {
  const ok = { ...mark, slug: "community:44" };
  const extra = { ...ok, title: "remove", html: "remove" };
  const bad = [
    null,
    42,
    [],
    undefined,
    ...[
      "community:0",
      "community:01",
      "community:9007199254740992",
      "https://example.org",
      "../",
      "",
      "studio/a",
      "x".repeat(181),
    ].map((slug) => ({ ...mark, slug })),
    ...[
      { at: -1 },
      { at: 1e20 },
      { block: -1 },
      { fraction: 1.1 },
      { percent: 0 },
      { percent: 1.1 },
      { percent: 101 },
      { fingerprint: 4294967296 },
    ].map((o) => ({ ...mark, ...o })),
  ];
  assert.deepEqual(parseLog(input([...bad, extra, mark, ok])), {
    enabled: true,
    marks: [ok, mark],
  });
  assert.deepEqual(parseLog("{bad"), parseLog(null));
  assert.deepEqual(parseLog('{"enabled":false,"marks":0}'), {
    enabled: false,
    marks: [],
  });
  assert.deepEqual(parseLog("x".repeat(65536)), parseLog(null));
});
test("reading state honors opt-out, clear and completion even when an older write is pending", () => {
  const initial = parseLog(input([mark]));
  const next = { ...mark, percent: 100, at: 3400 };
  const paused = { ...initial, enabled: false };
  assert.equal(advanceLog(paused, next, mark.at), paused);
  const clear = parseLog(null);
  assert.equal(advanceLog(clear, next, mark.at), clear);
  const done = advanceLog(initial, next, mark.at);
  assert.deepEqual(done.marks, [next]);
  assert.equal(advanceLog(done, mark, next.at), done);
  assert.equal(advanceLog(initial, next, 2200), initial);
  assert.deepEqual(initial.marks, [mark]);
});
test("the most recent 48 local marks stay ordered without duplicate slugs", () => {
  let log = parseLog(null);
  for (let i = 1; i <= 80; i++)
    log = advanceLog(log, { ...mark, slug: "test-" + i, at: i });
  assert.equal(log.marks.length, limit);
  assert.equal(log.marks[0].slug, "test-80");
  assert.equal(log.marks.at(-1).slug, "test-33");
  log = advanceLog(log, { ...mark, slug: "test-60", at: 81 }, 60);
  assert.equal(log.marks[0].slug, "test-60");
  assert.equal(new Set(log.marks.map((m) => m.slug)).size, limit);
});
test("the bottom boundary is the only path to 100 percent", () => {
  assert.equal(readingPercent(220, 2000, 720, 104), 0);
  assert.equal(readingPercent(-250, 1074, 720, 104), 50);
  assert.equal(readingPercent(-7500, 724, 720, 104), 99);
  assert.equal(readingPercent(-7500, 722, 720, 104), 100);
  assert.equal(readingPercent(0, 440, 600, 104), 100);
});
const block = (text, top, height) => ({
  tagName: "P",
  textContent: text,
  getBoundingClientRect: () => ({ top, bottom: top + height }),
});
test("paragraph resume tracks the gap after a paragraph, survives an inserted block and reflows on mobile", () => {
  const old = [block("a", -170, 150), block("b", 0, 195), block("c", 220, 40)];
  const mark = captureAnchor(old, 110);
  assert.equal(mark.block, 1);
  assert.equal(mark.fraction, 0.5);
  assert.equal(anchorOffset(old, 1, mark.fraction), 110);
  const mobile = [
    block("x", 0, 75),
    block("a", 100, 380),
    block("b", 510, 450),
    block("c", 1010, 64),
  ];
  const index = locateBlock(mobile, mark);
  assert.equal(index, 2);
  assert.equal(anchorOffset(mobile, index, mark.fraction), 760);
  assert.equal(locateBlock([block("changed", 0, 1)], mark), -1);
  assert.equal(captureAnchor([], 0), null);
  assert.equal(captureAnchor(old, 240).fraction, 0.5);
  assert.equal(captureAnchor(old, -999).fraction, 0);
});
