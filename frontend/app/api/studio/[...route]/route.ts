import { NextRequest, NextResponse } from "next/server";

// Allow only this API surface. Never expose the legacy POST /posts endpoint.
const reads = /^(me(\/stories\/[1-9][0-9]{0,15})?|public(\/[0-9]+)?)$/;
const writes = /^(account\/(login|register)|stories|logout|review)$/;
const limiters = new Map<string, { count: number; until: number }>();
function busy(key: string, maximum: number) {
  const now = Date.now();
  let bucket = limiters.get(key);
  if (!bucket || bucket.until < now) {
    if (limiters.size >= 4096) {
      for (const [k, v] of limiters) if (v.until < now) limiters.delete(k);
      if (limiters.size >= 4096) return true;
    }
    bucket = { count: 0, until: now + 60000 };
    limiters.set(key, bucket);
  }
  return ++bucket.count > maximum;
}

async function proxy(
  req: NextRequest,
  ctx: { params: Promise<{ route: string[] }> },
) {
  const path = (await ctx.params).route.join("/");
  const post = req.method === "POST";
  const error = (detail: string, status: number) =>
    NextResponse.json({ detail }, { status });
  if (!(post ? writes : reads).test(path)) return error("Không tìm thấy", 404);
  let body: string | undefined;
  if (post) {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("x-aie-studio") !== "1"
    )
      return error("Yêu cầu không hợp lệ", 403);
    const ip = req.headers.get("cf-connecting-ip") || "local";
    if (
      busy("post:" + ip, 60) ||
      (path.startsWith("account/") &&
        (busy("auth:" + ip, 12) || busy("global", 100)))
    )
      return error("Vui lòng thử lại sau một phút", 429);
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 256000)
      return error("Kích thước bài không hợp lệ", 413);
    body = await req.text();
  }
  const token = req.cookies.get("aie_session")?.value;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-aie-studio": "1",
  };
  if (!post && path.startsWith("me/stories/")) {
    const viewer = req.headers.get("x-aie-account") || "";
    if (!/^[a-z0-9_]{3,32}$/.test(viewer))
      return error("Hãy mở lại bàn viết.", 403);
    headers["x-aie-account"] = viewer;
  }
  if (token && /^[a-zA-Z0-9_-]{43}$/.test(token))
    headers.cookie = "aie_session=" + token;
  try {
    const base = process.env.API_URL || "http://127.0.0.1:8000";
    const result = await fetch(base + "/studio/" + path, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (result.status >= 500) throw Error();
    const response = new NextResponse(result.body, {
      status: result.status,
      headers: {
        "Cache-Control": "private, no-store",
        "content-type": "application/json",
      },
    });
    const cookie = result.headers.get("set-cookie");
    if (cookie) response.headers.set("set-cookie", cookie);
    return response;
  } catch {
    return error("Chưa kết nối được máy chủ biên tập", 503);
  }
}
export { proxy as GET, proxy as POST };
