const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseFeed,
  articlePath,
  latestArticle,
  matchingArticles,
  storyKey,
  contribution,
} = require("./.compiled/catalog.js");

test("reading a community plate checks the public identity again on each opening and never caches withdrawn text", async (t) => {
  const { loadSheet } = require("./.compiled/sheet-data.js");
  const valid = {
    id: 17,
    title: "Moving glass",
    status: "published",
    author: "station",
    updated: 100,
    body: "First copy",
  };
  let raw = valid;
  const fetch = t.mock.method(global, "fetch", async (url, init) => {
    assert.equal(url, "/api/studio/public/17");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    return { ok: !!raw, json: async () => raw };
  });
  for (const key of [
    "community:17/..",
    "community:017",
    "community:0",
    "community:9007199254740992",
  ])
    await assert.rejects(loadSheet(key), /Unexpected story/);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await loadSheet("community:17"), valid.body);
  for (raw of [
    { ...valid, status: "draft" },
    { ...valid, id: 16 },
    { ...valid, body: 42 },
    null,
  ]) {
    await assert.rejects(
      loadSheet("community:17"),
      /Unexpected public copy|Unavailable/,
    );
  }
  raw = { ...valid, body: "Revised copy" };
  assert.equal(await loadSheet("community:17"), raw.body);
  assert.equal(fetch.mock.callCount(), 6);
});

test("only validated public metadata reaches the rack, and ids never replace existing slugs", () => {
  const post = {
    id: 42,
    title: "  Hello  ",
    author: "studio_writer",
    status: "published",
    updated: 500,
    minutes: 2,
    body: "not on the shelf",
    href: "/somewhere",
  };
  const before = { slug: "42", title: "Intro", minutes: 10, updated: 600 };
  const result = parseFeed([
    post,
    post,
    null,
    {},
    ...[
      { status: "pending" },
      { status: "draft" },
      { id: 0 },
      { id: -1 },
      { id: "42" },
      { id: 1.5 },
      { id: Number.MAX_VALUE },
      { author: "!" },
      { title: "  " },
      { updated: Infinity },
    ].map((item) => ({ ...post, ...item })),
  ]);
  assert.deepEqual(result, [
    {
      storyId: 42,
      slug: "community:42",
      title: "Hello",
      author: "studio_writer",
      updated: 500,
      minutes: 2,
    },
  ]);
  assert.notEqual(storyKey(42), before.slug);
  assert.equal(articlePath(before), "/blog/42");
  assert.equal(articlePath(result[0]), "/community/42");
  assert.equal(latestArticle([before, ...result]), before);
  assert.equal(latestArticle([...result, before]), before);
  assert.equal(contribution({ ...post, minutes: undefined }).minutes, null);
  assert.equal(latestArticle([]), undefined);
  assert.throws(() => parseFeed({ detail: "offline" }));
});
test("the feed orders ties deterministically and chooses the newest article across sources", () => {
  const entries = parseFeed(
    [3, 4, 1].map((id) => ({
      id,
      author: "writer",
      title: "entry " + id,
      status: "published",
      updated: id === 1 ? 101 : 100,
    })),
  );
  assert.deepEqual(
    entries.map((e) => e.storyId),
    [1, 4, 3],
  );
  assert.equal(
    latestArticle([
      { slug: "legacy", title: "old", updated: 91, minutes: 1 },
      ...entries,
    ]).storyId,
    1,
  );
});

test("the original slot survives accent folding, author search, and the public index limit", () => {
  const feed = parseFeed(
    Array.from({ length: 101 }, (_, index) => ({
      id: index + 1,
      status: "published",
      author: "writer_" + index,
      title: "Bài " + index,
      updated: 1000 - index,
    })),
  );
  assert.equal(feed.length, 100);
  const source = [
    { title: "Mở đầu", slug: "intro" },
    { title: "Bộ nhớ đệm".normalize("NFD"), slug: "cache" },
    ...feed,
  ];
  assert.deepEqual(matchingArticles(source, " BO NHO ĐỆM ").results, [
    { article: source[1], number: 2 },
  ]);
  assert.deepEqual(matchingArticles(source, "@WRITER_99").results, [
    { article: source[101], number: 102 },
  ]);
  assert.equal(matchingArticles(source, "@writer_100").results.length, 0);
  assert.equal(matchingArticles(source, " ").results.length, 102);
});
