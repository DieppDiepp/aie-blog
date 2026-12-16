const assert = require("node:assert/strict");
const test = require("node:test");
const {
  writerFilter,
  writerPath,
  pageNumber,
  writerPage,
  writerPageSize,
} = require("./.compiled/writers.js");

test("Studio handles are unambiguous, including editorial names", () => {
  assert.equal(writerPath("nguyen"), "/authors/studio/nguyen");
  assert.equal(writerPath("a".repeat(32)), "/authors/studio/" + "a".repeat(32));
  for (const v of [
    "a".repeat(33),
    "aa",
    "@nguyen",
    "NGUYEN",
    "../nguyen",
    "a?b",
    "abc#def",
    null,
  ])
    assert.throws(() => writerPath(v));
  assert.equal(writerFilter("  @ĐỨC_ "), "duc_");
  assert.equal(writerFilter(undefined), "");
  for (const v of ["a%b", "abc def", "@/", "a".repeat(33)])
    assert.equal(writerFilter(v), null);
  assert.equal(pageNumber("29"), 29);
  for (const v of [null, ["2"], "2.9", "-2", "01", "1e3", "9999999"])
    assert.equal(pageNumber(v), 1);
});
test("directory validates metadata, dates, uniqueness and pagination", () => {
  const a = { author: "nguyen", count: 9, updated: 12 };
  const page = { items: [a], total: 21, page: 2 };
  assert.deepEqual(
    writerPage({ ...page, items: [{ ...a, secret: true }] }, 2),
    page,
  );
  assert.deepEqual(writerPage({ ...page, page: 3, items: [] }, 3).items, []);
  for (const bad of [
    { page: 1 },
    { total: 0 },
    { total: "2" },
    { items: [a, a] },
    { items: [null] },
    { items: [{ ...a, count: 0 }] },
    { items: [{ ...a, updated: 8640000000000001 }] },
    { items: [{ ...a, author: "/any" }] },
    {
      items: Array.from({ length: writerPageSize + 1 }, (_, i) => ({
        ...a,
        author: "user" + i,
      })),
    },
  ])
    assert.throws(() => writerPage({ ...page, ...bad }, 2), TypeError);
});
test("every title on a portfolio must be a distinct public story by the same writer", () => {
  const a = {
    id: 1,
    title: "Bản in",
    author: "nguyen",
    status: "published",
    updated: 126,
    body: "hidden",
  };
  const page = { page: 1, total: 1, author: a.author, items: [a] };
  const data = writerPage(page, 1, "nguyen");
  assert.equal(data.items[0].slug, "community:1");
  assert.equal(data.items[0].body, undefined);
  for (const bad of [
    { author: "another" },
    { items: [{ ...a, author: "another" }] },
    { items: [{ ...a, status: "pending" }] },
    { items: [{ ...a, status: "draft" }] },
    { items: [a, a], total: 2 },
    { items: [], total: 0 },
  ])
    assert.throws(
      () => writerPage({ ...page, ...bad }, 1, "nguyen"),
      TypeError,
    );
});
