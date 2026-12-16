const test = require("node:test");
const assert = require("node:assert/strict");
const { readSnapshot, writeSnapshot } = require("./.compiled/draft-cache.js");

test("draft snapshots stay scoped to one writer and contain no review authority", () => {
  const data = new Map();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
  });
  const first = {
    title: "Dữ liệu",
    body: "🍋".repeat(50000),
    origin: { id: 10, updated: 31 },
  };
  assert.equal(writeSnapshot("a", first), true);
  assert.deepEqual(readSnapshot("a"), first);
  assert.equal(readSnapshot("b"), null);
  writeSnapshot("b", {
    ...first,
    origin: { id: -1, updated: 31 },
    role: "editor",
    status: "published",
  });
  assert.deepEqual(readSnapshot("b"), { ...first, origin: null });
  writeSnapshot("a", null);
  assert.equal(readSnapshot("a"), null);
  assert.ok(readSnapshot("b"));
  writeSnapshot("b", { ...first, body: "a".repeat(50001) });
  assert.equal(readSnapshot("b"), null);
  data.set([...data.keys()][0], "{");
  assert.equal(readSnapshot("b"), null);
});
test("storage denial never throws into the editor", () => {
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get() {
      throw Error("blocked");
    },
  });
  assert.equal(readSnapshot("a"), null);
  assert.equal(writeSnapshot("a", null), false);
});
