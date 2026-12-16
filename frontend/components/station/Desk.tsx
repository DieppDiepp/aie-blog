import { useEffect, useRef, useState } from "react";
import Markdown from "./Markdown";
import Manuscript from "./Manuscript";

type Story = {
  id: number;
  title: string;
  body: string;
  updated: number;
  author: string;
  status: "draft" | "pending" | "published";
};
export type Account = {
  username: string;
  role: "contributor" | "editor" | "author";
  stories: Story[];
  queue: Story[];
};
type Action = "save" | "submit" | "publish";
const storyDate = new Intl.DateTimeFormat("vi-VN");
const empty = { title: "", body: "" };
const status = { draft: "Nháp", pending: "Chờ duyệt", published: "Đã đăng" };
const roles = {
  contributor: "Cộng tác viên",
  editor: "Biên tập viên",
  author: "Tác giả",
};
class StudioError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function request<T>(path: string, data?: object): Promise<T> {
  try {
    const r = await fetch(
      "/api/studio/" + path,
      data
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-AIE-Studio": "1",
            },
            body: JSON.stringify(data),
          }
        : { cache: "no-store" },
    );
    const result = await r.json();
    if (!r.ok)
      throw new StudioError(
        typeof result.detail === "string"
          ? result.detail
          : "Kiểm tra lại nội dung nhập.",
        r.status,
      );
    return result;
  } catch (e) {
    if (e instanceof StudioError) throw e;
    throw new Error("Mất kết nối với máy chủ. Hãy thử lại.");
  }
}

export function Desk({
  account,
  leave,
}: {
  account: Account;
  leave: () => void;
}) {
  const [user, setUser] = useState(account);
  const [story, setStory] = useState<Story | null>(null);
  const [review, setReview] = useState<Story | null>(null);
  const [draft, edit] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [view, preview] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const [sessionKey, resetSession] = useState(0);
  const [shelf, setShelf] = useState(false);
  const shelfButton = useRef<HTMLButtonElement>(null);
  const paper = useRef<HTMLElement>(null);
  const active = review || story;
  const frozen = story?.status === "published" && user.role === "contributor";
  const changed =
    !review &&
    (draft.title !== (story || empty).title ||
      draft.body !== (story || empty).body);
  const valid = !!draft.title.trim() && !!draft.body.trim();
  const writable = !review && !frozen;
  const canSave = writable && !busy && valid && !conflict;
  const sensitive = !!story && story.status !== "draft";
  const text = review || draft;
  const words = text.body.match(/\S+/g)?.length || 0;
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
  function select(item: Story | null, queue = false) {
    if (!discard()) return;
    resetSession((key) => key + 1);
    setStory(queue ? null : item);
    setReview(queue ? item : null);
    edit(!item || queue ? empty : { title: item.title, body: item.body });
    preview(false);
    setConflict(false);
    setMessage("");
    setShelf(false);
    paper.current?.scrollTo(0, 0);
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (error) {
      if (error instanceof StudioError && error.status === 409 && story)
        setConflict(true);
      setMessage(
        error instanceof Error ? error.message : "Không thể thực hiện.",
      );
    } finally {
      setBusy(false);
    }
  }
  function save(action: Action) {
    if (!canSave) return;
    if (
      action === "save" &&
      sensitive &&
      !confirm(
        story.status === "published"
          ? "Gỡ bài khỏi thư viện và chuyển về nháp?"
          : "Rút bài khỏi hàng chờ duyệt và lưu nháp?",
      )
    )
      return;
    run(async () => {
      const item = await request<Story>("stories", {
        account: user.username,
        id: story?.id,
        updated: story?.updated,
        ...draft,
        action,
      });
      setStory(item);
      edit({ title: item.title, body: item.body });
      setUser({
        ...user,
        stories: [item, ...user.stories.filter((it) => it.id !== item.id)],
        queue: user.queue.filter((it) => it.id !== item.id),
      });
      setMessage(
        {
          draft: "Đã lưu nháp",
          pending: "Đã gửi duyệt",
          published: "Đã xuất bản",
        }[item.status],
      );
    });
  }
  function decide(approve: boolean) {
    if (!review) return;
    run(async () => {
      const item = await request<Story>("review", {
        account: user.username,
        id: review.id,
        updated: review.updated,
        approve,
      });
      setUser({
        ...user,
        queue: user.queue.filter((it) => it.id !== review.id),
        stories: user.stories.map((it) => (it.id === item.id ? item : it)),
      });
      setReview(null);
      setMessage(approve ? "Đã xuất bản" : "Đã trả về bản nháp");
    });
  }
  function copyDraft() {
    setStory(null);
    setConflict(false);
    preview(false);
    setMessage("Bản sao chưa lưu. Bản trên máy chủ vẫn được giữ nguyên.");
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(["# " + text.title + "\n\n" + text.body], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = (text.title.trim() || "ban-thao") + ".md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function collection(title: string, items: Story[], queue = false) {
    return (
      <>
        <h2>
          {title}
          <span>{items.length}</span>
        </h2>
        {items.map((item) => (
          <button
            className="desk-story"
            key={item.id}
            aria-current={
              active?.id === item.id && !!review === queue ? "true" : undefined
            }
            disabled={busy}
            onClick={() => select(item, queue)}
          >
            <strong>{item.title}</strong>
            <span>
              {queue ? "@" + item.author : status[item.status]} ·{" "}
              {storyDate.format(item.updated)}
            </span>
          </button>
        ))}
      </>
    );
  }
  return (
    <div
      className="desk-space"
      data-shelf={shelf}
      onKeyDown={(e) => {
        if (e.key === "Escape" && shelf) {
          setShelf(false);
          shelfButton.current?.focus();
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (!e.repeat && canSave && !sensitive && changed) save("save");
          else if (sensitive && !busy)
            setMessage("Chọn thao tác bên dưới để đổi trạng thái bài viết.");
        }
      }}
    >
      <button
        className="desk-toggle"
        aria-controls="desk-shelf"
        aria-expanded={shelf}
        ref={shelfButton}
        onClick={() => setShelf(!shelf)}
      >
        {shelf ? "Đóng danh sách" : "Bài của tôi"}{" "}
        <span>
          {user.queue.length
            ? user.queue.length + " cần duyệt"
            : user.stories.length + " bài"}{" "}
          {shelf ? "↑" : "↓"}
        </span>
      </button>
      <aside id="desk-shelf">
        <div className="desk-profile">
          <strong>@{user.username}</strong>
          <span>{roles[user.role]}</span>
        </div>
        <button
          disabled={busy}
          className="desk-new"
          onClick={() => select(null)}
        >
          ＋ Bài mới
        </button>
        <div className="desk-list">
          {user.queue.length > 0 && collection("Cần duyệt", user.queue, true)}
          {collection("Bài của tôi", user.stories)}
          {!user.stories.length && <p>Bản thảo bạn lưu sẽ hiện ở đây.</p>}
        </div>
        {shelf && (
          <p className="desk-mobile-feedback" role="status">
            {busy ? "Đang xử lý…" : message}
          </p>
        )}
        <div className="desk-account">
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const next = await request<Account>("me");
                if (next.username !== user.username)
                  throw new Error(
                    "Tài khoản đã thay đổi. Tải bản thảo trước khi mở lại trang.",
                  );
                setUser(next);
                setMessage("Đã cập nhật danh sách bài.");
              })
            }
          >
            Làm mới
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (discard())
                run(async () => {
                  await request("logout", {});
                  leave();
                });
            }}
          >
            Đăng xuất
          </button>
        </div>
      </aside>
      <section className="desk-paper" aria-label="Bàn viết">
        <div className="desk-tools">
          <span className="desk-tag">
            {review
              ? "@" + review.author
              : changed
                ? "Chưa lưu"
                : story
                  ? status[story.status]
                  : "Bản thảo mới"}
          </span>
          <div>
            {story?.status === "published" && (
              <a href={"/community/" + story.id} target="_blank" rel="noopener">
                Xem bài ↗
              </a>
            )}
            {writable && (
              <button
                disabled={busy}
                onClick={() => {
                  preview(!view);
                  paper.current?.scrollTo(0, 0);
                }}
              >
                {view ? "Chỉnh sửa" : "Xem trước"}
              </button>
            )}
          </div>
        </div>
        <section ref={paper} className="desk-sheet">
          {(view || !writable) && (
            <>
              <h1>{text.title || "Chưa có tiêu đề"}</h1>
              <Markdown text={text.body} />
            </>
          )}
          {writable && (
            <div className="desk-inputs" hidden={view}>
              <Manuscript
                key={sessionKey}
                value={draft}
                busy={busy}
                change={(next) => {
                  edit(next);
                  if (!conflict) setMessage("");
                }}
              />
            </div>
          )}
        </section>
        <div className="desk-metrics">
          <span>
            {words} từ · {text.body.length.toLocaleString("vi-VN")} / 50.000 ký
            tự
          </span>
          {!review && (
            <button
              disabled={!text.body && !text.title}
              onClick={download}
              aria-label="Tải bản thảo Markdown"
            >
              ↓ .md
            </button>
          )}
        </div>
        <p role="status" className="desk-notice">
          {busy ? "Đang xử lý…" : message}
        </p>
        {review ? (
          <div className="desk-actions">
            <button disabled={busy} onClick={() => decide(false)}>
              Trả về nháp
            </button>
            <button
              className="desk-primary"
              disabled={busy}
              onClick={() => decide(true)}
            >
              Duyệt đăng
            </button>
          </div>
        ) : frozen ? (
          <p className="desk-tip">
            Bài đã đăng. Hãy liên hệ biên tập viên nếu cần sửa.
          </p>
        ) : conflict ? (
          <div className="desk-actions">
            <button className="desk-primary" onClick={copyDraft}>
              Giữ thành bản sao
            </button>
          </div>
        ) : (
          <fieldset className="desk-actions" disabled={!canSave}>
            <button
              title={sensitive ? undefined : "Ctrl + S / ⌘ + S"}
              onClick={() => save("save")}
            >
              {story?.status === "pending"
                ? "Rút về nháp"
                : story?.status === "published"
                  ? "Chuyển về nháp"
                  : "Lưu nháp"}
            </button>
            {user.role === "contributor" ? (
              <button
                className="desk-primary"
                disabled={story?.status === "pending" && !changed}
                onClick={() => save("submit")}
              >
                {story?.status === "pending" ? "Gửi lại" : "Gửi duyệt"} →
              </button>
            ) : (
              <button
                className="desk-primary"
                disabled={story?.status === "published" && !changed}
                onClick={() => save("publish")}
              >
                {story?.status === "published" ? "Cập nhật" : "Xuất bản"} →
              </button>
            )}
          </fieldset>
        )}
      </section>
    </div>
  );
}
