"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Markdown from "@/components/station/Markdown";

type Story = {
  id: number;
  title: string;
  body: string;
  updated: number;
  author: string;
  status: "draft" | "pending" | "published";
};
type Account = {
  username: string;
  role: "contributor" | "editor" | "author";
  stories: Story[];
  queue: Story[];
};
type Draft = Pick<Story, "title" | "body"> & Partial<Story>;
const empty = { title: "", body: "" };
const status = { draft: "Nháp", pending: "Chờ duyệt", published: "Đã đăng" };
const roles = {
  contributor: "Cộng tác viên",
  editor: "Biên tập viên",
  author: "Tác giả",
};
async function request<T>(path: string, data?: object): Promise<T> {
  const r = await fetch(
    "/api/studio/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-AIE-Studio": "1" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const result = await r.json();
  if (!r.ok)
    throw new Error(
      typeof result.detail === "string"
        ? result.detail
        : "Kiểm tra lại nội dung nhập",
    );
  return result;
}

export default function Studio() {
  const [user, setUser] = useState<Account | null>(null);
  const [busy, setBusy] = useState(true);
  const [text, setText] = useState("");
  const [register, setRegister] = useState(false);
  const [draft, edit] = useState<Draft>(empty);
  const [view, preview] = useState(false);
  const [review, setReview] = useState<Story | null>(null);
  const [changed, setChanged] = useState(false);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setText("");
    try {
      await task();
    } catch (e) {
      setText(e instanceof Error ? e.message : "Không thể thực hiện");
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    setUser(await request<Account>("me"));
  }
  useEffect(() => {
    fetch("/api/studio/me", { cache: "no-store" })
      .then(async (r) => {
        if (r.ok) setUser(await r.json());
        else if (r.status !== 401)
          setText("Chưa kết nối được máy chủ biên tập.");
      })
      .catch(() => setText("Không kết nối được máy chủ."))
      .finally(() => setBusy(false));
  }, []);
  useEffect(() => {
    if (!changed) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  function discard() {
    return !changed || confirm("Bỏ thay đổi chưa lưu?");
  }
  function select(item: Draft, queue = false) {
    if (!discard()) return;
    setReview(queue ? (item as Story) : null);
    edit(queue ? empty : item);
    preview(false);
    setChanged(false);
    setText("");
  }
  function save(action: string) {
    if (
      action === "save" &&
      draft.status === "published" &&
      !confirm("Gỡ bài khỏi thư viện và chuyển về nháp?")
    )
      return;
    run(async () => {
      const item = await request<Story>("stories", {
        id: draft.id,
        title: draft.title,
        body: draft.body,
        action,
      });
      edit(item);
      setChanged(false);
      setText("Đã lưu / " + status[item.status]);
      await reload();
    });
  }
  function decide(approve: boolean) {
    if (!review) return;
    run(async () => {
      await request("review", {
        id: review.id,
        updated: review.updated,
        approve,
      });
      setReview(null);
      await reload();
      setText(approve ? "Đã xuất bản" : "Đã trả về bản nháp");
    });
  }
  if (!user)
    return (
      <main className="auth-layout">
        <div className="auth-photo" />
        <form
          className="workshop"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(async () => {
              await request(
                register ? "account/register" : "account/login",
                Object.fromEntries(form),
              );
              await reload();
            });
          }}
        >
          <small>/// &nbsp; AIE STUDIO</small>
          <h1>{register ? "Tạo tài khoản" : "Đăng nhập"}</h1>
          <p>
            {register
              ? "Viết bản thảo và gửi cho nhóm biên tập."
              : "Mở bàn viết của bạn tại trạm."}
          </p>
          <label>
            Tên tài khoản
            <input
              name="username"
              required
              pattern="[a-z0-9_]{3,32}"
              title="3 đến 32 chữ thường a-z, số hoặc dấu gạch dưới"
              autoComplete="username"
            />
          </label>
          <label>
            Mật khẩu
            <input
              type="password"
              name="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete={register ? "new-password" : "current-password"}
            />
          </label>
          <p className="hint">
            Tên gồm 3–32 chữ a–z, số hoặc dấu gạch dưới. Mật khẩu từ 12 ký tự.
          </p>
          <p role="status">{busy ? "Đang kết nối…" : text}</p>
          <button className="primary" disabled={busy}>
            {register ? "Tạo tài khoản" : "Đăng nhập"} →
          </button>
          <button
            type="button"
            onClick={() => {
              setRegister(!register);
              setText("");
            }}
          >
            {register ? "Đã có tài khoản" : "Tạo tài khoản"}
          </button>
        </form>
      </main>
    );
  const frozen = draft.status === "published" && user.role === "contributor";
  return (
    <main className="workshop studio-grid">
      <aside>
        <small>{roles[user.role]}</small>
        <h2>@{user.username}</h2>
        <button
          className="primary"
          disabled={busy}
          onClick={() => select(empty)}
        >
          + Bài mới
        </button>
        <button
          disabled={busy}
          onClick={() => {
            if (discard())
              run(async () => {
                await request("logout", {});
                edit(empty);
                setReview(null);
                setChanged(false);
                setUser(null);
              });
          }}
        >
          Đăng xuất
        </button>
        {user.queue.length > 0 && <h3>Cần duyệt</h3>}
        {user.queue.map((it) => (
          <button disabled={busy} key={it.id} onClick={() => select(it, true)}>
            {it.title} / @{it.author}
          </button>
        ))}
        <h3>Bài của tôi</h3>
        {user.stories.map((it) => (
          <button disabled={busy} key={it.id} onClick={() => select(it)}>
            {it.title}
            <span>{status[it.status]}</span>
          </button>
        ))}
      </aside>
      <section>
        {review ? (
          <>
            <small>Bản gửi duyệt / @{review.author}</small>
            <h1>{review.title}</h1>
            <Markdown text={review.body} />
            <button
              disabled={busy}
              className="primary"
              onClick={() => decide(true)}
            >
              Duyệt đăng
            </button>
            <button disabled={busy} onClick={() => decide(false)}>
              Trả về bản nháp
            </button>
          </>
        ) : (
          <>
            <div className="studio-tools">
              <small>
                {changed
                  ? "Chưa lưu"
                  : draft.status
                    ? status[draft.status]
                    : "Bản thảo mới"}
              </small>
              {draft.status === "published" && (
                <Link href={"/community/" + draft.id}>Xem bài ↗</Link>
              )}
              {!frozen && (
                <button onClick={() => preview(!view)}>
                  {view ? "Chỉnh sửa" : "Xem trước"}
                </button>
              )}
            </div>
            {view || frozen ? (
              <>
                <h1>{draft.title}</h1>
                <Markdown text={draft.body} />
              </>
            ) : (
              <>
                <input
                  className="subject"
                  aria-label="Tiêu đề"
                  placeholder="Tiêu đề bài viết"
                  maxLength={180}
                  disabled={busy}
                  value={draft.title}
                  onChange={(e) => {
                    edit({ ...draft, title: e.target.value });
                    setChanged(true);
                  }}
                />
                <textarea
                  aria-label="Nội dung"
                  placeholder="Viết bằng Markdown. Dùng ## cho đề mục và ba dấu huyền cho khối mã."
                  value={draft.body}
                  maxLength={50000}
                  disabled={busy}
                  onChange={(e) => {
                    edit({ ...draft, body: e.target.value });
                    setChanged(true);
                  }}
                />
              </>
            )}
            {!frozen && (
              <fieldset
                disabled={busy || !draft.title.trim() || !draft.body.trim()}
              >
                <button onClick={() => save("save")}>
                  {draft.status === "published" ? "Chuyển về nháp" : "Lưu nháp"}
                </button>
                {user.role === "contributor" ? (
                  <button className="primary" onClick={() => save("submit")}>
                    Gửi duyệt →
                  </button>
                ) : (
                  <button className="primary" onClick={() => save("publish")}>
                    Xuất bản →
                  </button>
                )}
              </fieldset>
            )}
          </>
        )}
        <p role="status">{text}</p>
      </section>
    </main>
  );
}
