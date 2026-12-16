const assert = require("node:assert/strict");

// The browser suite also runs with only Next.js on CI. Keep all writing,
// account creation and review traffic inside this throwaway browser context.
module.exports = async function checkStudio(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  t.after(() => p.close());
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const saved = [],
    decisions = [];
  let account = null,
    fail = false,
    stale = false;
  const published = {
    id: 4,
    title: "Đã xuất bản",
    author: "test_writer",
    status: "published",
    body: "Nội dung đã khóa",
    updated: 1234,
  };
  await p.route("**/*", (r) => {
    const req = r.request(),
      url = req.url();
    if (!url.startsWith(base)) return r.abort();
    if (!url.startsWith(base + "api/studio/")) return r.continue();
    const path = url.slice((base + "api/studio/").length);
    const send = (json, status = 200) => r.fulfill({ status, json });
    if (path === "me") {
      if (!account) return send({}, 401);
      const row = ({ body, ...meta }) => meta;
      return send({
        ...account,
        stories: account.stories.map(row),
        queue: account.queue.map(row),
      });
    }
    if (path.startsWith("me/stories/")) {
      if (!account || req.headers()["x-aie-account"] !== account.username)
        return send({}, 403);
      const item = [...account.stories, ...account.queue].find(
        (it) => it.id === Number(path.split("/").at(-1)),
      );
      return item ? send(item) : send({}, 404);
    }
    if (req.method() !== "POST" || req.headers()["x-aie-studio"] !== "1")
      return send({}, 403);
    const data = req.postDataJSON();
    if (path === "account/register") {
      account = {
        username: data.username,
        role: "contributor",
        stories: [published],
        queue: [],
      };
      return send({ username: data.username });
    }
    if (path === "logout") {
      account = null;
      return send({ ok: true });
    }
    if (!account || data.account !== account.username) return send({}, 403);
    if (path === "stories") {
      saved.push(data);
      if (fail) return r.abort();
      if (stale) return send({ detail: "Bản thảo đã thay đổi." }, 409);
      const item = {
        id: data.id || 10 + saved.length,
        title: data.title,
        body: data.body,
        status: data.action === "save" ? "draft" : "pending",
        updated: 2000 + saved.length,
        author: account.username,
      };
      account.stories = [
        item,
        ...account.stories.filter((it) => it.id !== item.id),
      ];
      return send(item);
    }
    if (path === "review") {
      decisions.push(data);
      return send({ ...account.queue[0], status: "published", updated: 8200 });
    }
    return send({}, 404);
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const note = (msg) =>
    p.locator(".desk-paper [role=status]").filter({ hasText: msg }).waitFor();
  async function fit() {
    await p.evaluate(() => document.fonts.ready);
    assert.equal(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              ".desk-paper,.desk-actions,.desk-format",
            ),
          ].every(
            (el) => !el.clientWidth || el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
      true,
    );
  }
  await p.goto(base + "studio", { waitUntil: "domcontentloaded" });
  await button("Tạo tài khoản").click();
  await p.getByLabel("Tên tài khoản").fill("test_writer");
  await p.getByLabel("Mật khẩu").fill("throwaway-fixture");
  await button("Tạo tài khoản").click();
  const title = p.getByLabel("Tiêu đề", { exact: true }),
    body = p.getByLabel("Nội dung", { exact: true });
  await title.fill("Mô hình hóa dữ liệu");
  await title.press("Enter");
  assert.ok(await body.evaluate((el) => document.activeElement === el));
  await body.fill("Dữ liệu");
  await body.selectText();
  await button("In đậm").click();
  assert.equal(await body.inputValue(), "**Dữ liệu**");
  await body.press("Control+z");
  assert.equal(await body.inputValue(), "Dữ liệu");
  await body.selectText();
  await body.press("Control+b");
  await body.press("Control+b");
  assert.equal(await body.inputValue(), "Dữ liệu");
  await body.press("Control+z");
  assert.equal(await body.inputValue(), "**Dữ liệu**");
  await button("Xem trước").click();
  assert.equal(await p.locator(".community strong").innerText(), "Dữ liệu");
  await button("Chỉnh sửa").click();
  await body.press("Control+s");
  await note("Đã lưu nháp");
  assert.ok(await body.evaluate((el) => document.activeElement === el));
  assert.equal(saved[0].id, undefined);
  assert.equal(saved[0].action, "save");
  await fit();
  const content =
    "## Mở đầu\n\nĐây là bản mới.\n\n![Ảnh](https://example.invalid/image.png)\n\n<script>throw Error()</script>";
  await body.fill(content);
  await button("Xem trước").click();
  await p.locator(".community h2").waitFor();
  assert.equal(await p.locator(".community img, .community script").count(), 0);
  await button("Chỉnh sửa").click();
  p.once("dialog", (dialog) => dialog.dismiss());
  await p.locator(".desk-new").click();
  assert.equal(await body.inputValue(), content);
  fail = true;
  await button("Lưu nháp").click();
  await note("Mất kết nối");
  assert.equal(await body.inputValue(), content);
  fail = false;
  stale = true;
  await button("Lưu nháp").click();
  await note("đã thay đổi");
  assert.equal(saved.at(-1).updated, 2001);
  assert.equal(saved.at(-1).id, 11);
  await button("Giữ thành bản sao").click();
  stale = false;
  assert.equal(await body.inputValue(), content);
  const downloadPromise = p.waitForEvent("download");
  await button("Tải bản thảo Markdown").click();
  const file = await downloadPromise;
  assert.ok(file.suggestedFilename().endsWith(".md"));
  assert.equal(
    await require("node:fs/promises").readFile(await file.path(), "utf8"),
    "# Mô hình hóa dữ liệu\n\n" + content,
  );
  await button("Gửi duyệt →").click();
  await note("Đã gửi duyệt");
  assert.equal(saved.at(-1).id, undefined);
  assert.equal(saved.at(-1).action, "submit");
  await body.press("Control+s");
  await note("Chọn thao tác");
  assert.equal(saved.length, 4);
  await p.setViewportSize({ width: 320, height: 640 });
  await fit();
  await p.locator(".desk-toggle").click();
  await p.locator(".desk-story").filter({ hasText: published.title }).click();
  await p.getByText("Nội dung đã khóa").waitFor();
  assert.equal(await body.count(), 0);
  await p.locator(".desk-toggle").click();
  await button("Đăng xuất").click();
  await button("Đăng nhập").waitFor();
  await fit();
  account = {
    username: "test_editor",
    role: "editor",
    stories: [],
    queue: [
      {
        ...published,
        id: 87,
        updated: 8100,
        status: "pending",
        title: "Bài gửi duyệt",
      },
    ],
  };
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator(".desk-toggle").click();
  await p.locator(".desk-story").click();
  await fit();
  await button("Duyệt đăng").click();
  await note("Đã xuất bản");
  assert.deepEqual(decisions, [
    { id: 87, updated: 8100, approve: true, account: "test_editor" },
  ]);
  assert.deepEqual(errors, []);
};
