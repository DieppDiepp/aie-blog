const assert = require("node:assert/strict");
module.exports = async function recovery(t, browser, base) {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  t.after(() => p.close());
  p.setDefaultTimeout(9000);
  const errors = [],
    writes = [],
    reads = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  let logged = true;
  const username = "writer";
  const list = [
    "Đồ thị",
    "Điện toán",
    "Thiên văn",
    "Quang học",
    "Mạng nơ-ron",
  ].map((title, i) => ({
    title,
    id: i + 1,
    updated: 120 + i,
    author: username,
    status: i === 2 ? "pending" : "draft",
  }));
  await p.route("**/*", (r) => {
    const req = r.request(),
      url = req.url();
    if (!url.startsWith(base)) return r.abort();
    if (!url.startsWith(base + "api/studio/")) return r.continue();
    const path = url.slice((base + "api/studio/").length);
    const send = (json, status = 200) => r.fulfill({ json, status });
    if (!logged) return send({}, 401);
    if (path === "me")
      return send({ username, role: "contributor", stories: list, queue: [] });
    if (path === "logout") {
      logged = false;
      return send({ ok: true });
    }
    if (path.startsWith("me/stories/")) {
      const id = Number(path.split("/").at(-1));
      reads.push([id, req.headers()["x-aie-account"]]);
      if (id !== 1) return send({ detail: "Không còn quyền đọc" }, 404);
      return send({ ...list[0], body: "Dữ liệu trên máy chủ" });
    }
    if (path === "stories") {
      const data = req.postDataJSON();
      writes.push(data);
      return send({
        ...data,
        id: data.id || 9,
        updated: 301,
        author: username,
        status: "draft",
      });
    }
    return send({}, 404);
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const note = (msg) =>
    p.locator(".desk-notice").filter({ hasText: msg }).waitFor();
  const body = p.getByLabel("Nội dung", { exact: true });
  const shelf = p.locator(".desk-story");
  const key = "aie.studio.tab.v1.writer";
  const reload = () => p.reload({ waitUntil: "domcontentloaded" });
  const backedUp = () =>
    p.waitForFunction((key) => !!sessionStorage.getItem(key), key);
  const cleared = () =>
    p.waitForFunction((key) => !sessionStorage.getItem(key), key);
  const resume = button("Khôi phục bản thảo");
  await p.goto(base + "studio", { waitUntil: "domcontentloaded" });
  const query = p.getByLabel("Tìm bản thảo");
  await query.fill("do thi");
  assert.equal(await shelf.count(), 1);
  await query.press("Escape");
  const filter = p.getByLabel("Lọc trạng thái");
  await filter.selectOption("pending");
  assert.match(await shelf.innerText(), /Thiên văn/);
  await filter.selectOption("draft");
  assert.deepEqual(reads, []);
  await shelf.first().click();
  await p.locator(".desk-story[aria-current=true]").waitFor();
  assert.deepEqual(reads, [[1, username]]);
  assert.equal(await body.inputValue(), "Dữ liệu trên máy chủ");
  await body.fill("Ghi chú chưa lưu");
  await shelf.nth(1).click();
  await note("Không còn quyền");
  assert.equal(await body.inputValue(), "Ghi chú chưa lưu");
  await backedUp();
  await reload();
  await resume.click();
  await note("Đã khôi phục");
  assert.equal(await body.inputValue(), "Ghi chú chưa lưu");
  await body.press("Control+s");
  await note("Đã lưu nháp");
  assert.equal(writes[0].id, 1);
  assert.equal(writes[0].updated, 120);
  await cleared();
  await body.fill("Giữ lại dù có xung đột");
  list[0].updated = 302;
  await reload();
  await p.setViewportSize({ width: 320, height: 560 });
  await resume.waitFor();
  assert.equal(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector(".desk-backup").scrollWidth <=
          document.querySelector(".desk-backup").clientWidth + 1,
    ),
    true,
  );
  if (process.env.STATION_SCREENSHOTS)
    await p.screenshot({ path: "resume-mobile.png" });
  await resume.click();
  await note("bản sao");
  assert.equal(await body.inputValue(), "Giữ lại dù có xung đột");
  await button("Lưu nháp").click();
  await note("Đã lưu nháp");
  assert.equal(writes[1].id, undefined);
  assert.equal(writes[1].updated, undefined);
  await cleared();
  await p.locator(".desk-toggle").click();
  await p.locator(".desk-new").click();
  await body.fill("Bài mới");
  await reload();
  await button("Bỏ bản tạm").click();
  await body.waitFor();
  await cleared();
  assert.equal(await body.inputValue(), "");
  await body.fill("Đăng xuất an toàn");
  await backedUp();
  await p.locator(".desk-toggle").click();
  await button("Đăng xuất").click();
  await button("Đăng nhập").waitFor();
  await cleared();
  assert.deepEqual(errors, []);
};
