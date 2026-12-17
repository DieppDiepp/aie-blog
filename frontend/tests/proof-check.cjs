const assert = require("node:assert/strict");
module.exports = async function checkProof(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1360, height: 820 },
    reducedMotion: "reduce",
  });
  t.after(() => p.close());
  p.setDefaultTimeout(8000);
  const errors = [],
    writes = [];
  p.on("pageerror", (err) => errors.push(err.message));
  await p.route("**/*", (route) => {
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    if (url === base + "api/studio/me")
      return route.fulfill({
        json: {
          username: "test_writer",
          role: "contributor",
          stories: [],
          queue: [],
        },
      });
    if (url.startsWith(base + "api/studio/")) {
      writes.push(url);
      return route.abort();
    }
    return route.continue();
  });
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const body = p.getByLabel("Nội dung", { exact: true }),
    proof = p.locator(".desk-proof");
  const index = proof.locator("select"),
    pen = btn("Sửa mục này");
  const pose = () =>
    body.evaluate((el) => ({
      start: el.selectionStart,
      end: el.selectionEnd,
      scroll: el.scrollTop,
      focused: document.activeElement === el,
    }));
  const shot = async (name) => {
    if (process.env.STATION_SCREENSHOTS)
      await p.screenshot({ path: "proof-" + name + ".png" });
  };
  const fits = () =>
    p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [
          ...document.querySelectorAll(
            ".desk-paper,.desk-tools,.desk-sheet,.desk-format,.proof-bar",
          ),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  await p.goto(base + "studio", { waitUntil: "domcontentloaded" });
  const intro =
    "Một câu hỏi ngắn có thể khớp với hàng nghìn tài liệu. Làm sao ta chọn được **ba đoạn** đáng đọc nhất?\n\n## Từ văn bản đến vector\n\nMỗi đoạn văn được biểu diễn bằng một điểm trong không gian nhiều chiều. Để so sánh, ta chuẩn hóa độ dài trước khi tính tích vô hướng.\n\n~~~python\nquery = encode(question)\nscores = docs @ query\ntop = scores.argsort()[-3:]\n~~~\n\n### Thử nghiệm\n\n";
  const long =
    "Kiểm tra độ chính xác trên tập câu hỏi tiếng Việt. Lưu cả câu trả lời và các đoạn đã dùng làm bằng chứng. 🌿\n\n".repeat(
      12,
    );
  const text =
    intro +
    long +
    "~~~md\n## Đề mục giả\n~~~\n\nThử nghiệm\n---\n\n[Ví dụ](/blog)\n\n" +
    long +
    "## Kết luận\n\nĐo lại.\n";
  await p
    .getByLabel("Tiêu đề", { exact: true })
    .fill("Tìm kiếm ngữ nghĩa với Python");
  await body.fill(text);
  await body.press("Control+Home");
  await btn("Song song").click();
  await index.waitFor();
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await pen.count(), 4);
  assert.deepEqual(await index.locator("option").allTextContents(), [
    "Mục lục · 4",
    "Đầu bài",
    "01 Từ văn bản đến vector",
    "02 ↳ Thử nghiệm",
    "03 Thử nghiệm",
    "04 Kết luận",
  ]);
  assert.equal(await proof.locator("a").getAttribute("target"), "_blank");
  assert.ok(await fits());
  await shot("desktop");
  await index.selectOption("2");
  assert.ok(
    await proof
      .locator("h2")
      .nth(1)
      .evaluate((el) => el === document.activeElement),
  );
  await pen.nth(2).click();
  const target = text.indexOf("Thử nghiệm\n---");
  let pos = await pose();
  assert.equal(pos.start, target);
  assert.ok(pos.focused && pos.scroll > 0, JSON.stringify(pos));
  await p.keyboard.insertText("Lặp lại ");
  await proof.getByText("Lặp lại Thử nghiệm", { exact: true }).waitFor();
  assert.equal(
    await body.inputValue(),
    text.slice(0, target) + "Lặp lại " + text.slice(target),
  );
  await body.press("Control+z");
  assert.equal(await body.inputValue(), text);
  await btn("Xem trước").click();
  await index.selectOption("3");
  await pen.last().click();
  pos = await pose();
  assert.equal(pos.start, text.indexOf("## Kết luận"));
  assert.ok(pos.focused && pos.scroll > 0, JSON.stringify(pos));
  await body.press("Shift+ArrowRight");
  const before = await pose();
  await btn("Xem trước").click();
  await btn("Chỉnh sửa").click();
  assert.deepEqual(await pose(), before);
  await btn("Song song").click();
  for (const width of [1180, 1024, 850, 390, 320]) {
    await p.setViewportSize({ width, height: width === 320 ? 640 : 820 });
    if (width < 1024) await proof.waitFor({ state: "detached" });
    assert.ok(await fits(), "width " + width);
    assert.equal(await body.inputValue(), text);
  }
  await btn("Xem trước").click();
  await index.selectOption("2");
  assert.ok(await fits());
  await shot("mobile");
  await pen.nth(2).click();
  pos = await pose();
  assert.equal(pos.start, target);
  assert.ok(pos.focused && pos.scroll > 0, JSON.stringify(pos));
  await shot("source");
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
};
