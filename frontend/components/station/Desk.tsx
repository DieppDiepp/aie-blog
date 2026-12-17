import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { validHandle, writerPath } from "./writers";
import Proof from "./Proof";
import Manuscript from "./Manuscript";

import { Backup, useBackup } from "./Resume";
import { downloadDraft, writeSnapshot } from "./draft-cache";
import { DeskList, status } from "./DeskList";

export type Row = {
  id: number;
  title: string;
  updated: number;
  author: string;
  status: "draft" | "pending" | "published";
};
type Story = Row & { body: string };
function summary({ id, title, updated, author, status }: Story): Row {
  return { id, title, updated, author, status };
}
export type Account = {
  username: string;
  role: "contributor" | "editor" | "author";
  stories: Row[];
  queue: Row[];
};
type Action = "save" | "submit" | "publish";
const empty = { title: "", body: "" };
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
export async function request<T>(
  path: string,
  data?: object,
  viewer?: string,
): Promise<T> {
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
        : {
            cache: "no-store",
            headers: viewer ? { "X-AIE-Account": viewer } : undefined,
          },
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

async function fetchStory(id: number, username: string, queue: boolean) {
  const item = await request<Story>("me/stories/" + id, undefined, username);
  if (
    item.id !== id ||
    typeof item.body !== "string" ||
    (queue ? item.status !== "pending" : item.author !== username)
  )
    throw new Error("Bài này đã thay đổi. Hãy làm mới danh sách.");
  return item;
}
function discard(changed: boolean) {
  return !changed || confirm("Bỏ thay đổi chưa lưu?");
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
  const [mode, setMode] = useState<"write" | "preview" | "split">("write");
  const view = mode === "preview";
  const split = mode === "split";
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const [sessionKey, resetSession] = useState(0);
  const [shelf, setShelf] = useState(false);
  const shelfButton = useRef<HTMLButtonElement>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  const restore = useRef<{ scroll: number; offset?: number } | null>(null);
  useEffect(() => {
    if (!split) return;
    const narrow = matchMedia("(width < 1024px)");
    function collapse() {
      if (narrow.matches) setMode("write");
    }
    collapse();
    narrow.addEventListener("change", collapse);
    return () => narrow.removeEventListener("change", collapse);
  }, [split]);

  useLayoutEffect(() => {
    if (view || !restore.current || !source.current) return;
    const { scroll, offset } = restore.current;
    restore.current = null;
    const field = source.current;
    if (offset !== undefined) field.setSelectionRange(offset, offset);
    field.focus();
    if (offset === undefined) field.scrollTop = scroll;
  }, [view]);
  function revise(offset: number) {
    const field = source.current;
    if (!field || busy) return;
    if (view) {
      restore.current = { offset, scroll: 0 };
      setMode("write");
    } else {
      field.setSelectionRange(offset, offset);
      field.focus();
    }
  }
  const active = review || story;
  const frozen = story?.status === "published" && user.role === "contributor";
  const changed =
    !review &&
    (draft.title !== (story || empty).title ||
      draft.body !== (story || empty).body);
  const backup = useBackup(
    user.username,
    draft,
    changed,
    story?.status === "draft" ? story : null,
  );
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
  const run = useCallback(
    async (task: () => Promise<void>) => {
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
    },
    [busy, story],
  );
  const select = useCallback(
    (row: Row | null, queue = false) => {
      if (busy || !discard(changed)) return;
      run(async () => {
        // Never discard the current manuscript on a failed or revoked read.
        const item = row
          ? await fetchStory(row.id, user.username, queue)
          : null;
        if (item) {
          const meta = summary(item);
          const refresh = (it: Row) => (it.id === meta.id ? meta : it);
          setUser((old) => ({
            ...old,
            stories: old.stories.map(refresh),
            queue: old.queue
              .map(refresh)
              .filter((it) => it.status === "pending"),
          }));
        }
        resetSession((key) => key + 1);
        setStory(queue ? null : item);
        setReview(queue ? item : null);
        edit(!item || queue ? empty : { title: item.title, body: item.body });
        setMode("write");
        restore.current = null;
        setConflict(false);
        setMessage("");
        setShelf(false);
      });
    },
    [busy, changed, user.username, run],
  );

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
        stories: [
          summary(item),
          ...user.stories.filter((it) => it.id !== item.id),
        ],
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
        stories: user.stories.map((it) =>
          it.id === item.id ? summary(item) : it,
        ),
      });
      setReview(null);
      setMessage(approve ? "Đã xuất bản" : "Đã trả về bản nháp");
    });
  }
  function copyDraft() {
    setStory(null);
    setConflict(false);
    setMode("write");
    setMessage("Bản sao chưa lưu. Bản trên máy chủ vẫn được giữ nguyên.");
  }
  if (backup.pending) {
    const snapshot = backup.pending;
    return (
      <Backup
        snapshot={snapshot}
        busy={busy}
        discard={backup.finish}
        resume={() => {
          run(async () => {
            let original: Story | null = null;
            if (snapshot.origin) {
              const { id, updated } = snapshot.origin;
              try {
                const latest = await fetchStory(id, user.username, false);
                if (latest.updated === updated && latest.status === "draft")
                  original = latest;
              } catch {
                // A failed read can only produce a new, unlinked copy.
              }
            }
            setStory(original);
            edit({ title: snapshot.title, body: snapshot.body });
            setMessage(
              !original && snapshot.origin
                ? "Đã mở thành bản sao. Bản trên máy chủ được giữ nguyên."
                : "Đã khôi phục bản tạm.",
            );
            backup.finish();
          });
        }}
      />
    );
  }
  return (
    <div
      className="desk-space"
      data-shelf={shelf}
      data-split={split}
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
          <strong>
            {validHandle(user.username) &&
            user.stories.some((s) => s.status === "published") ? (
              <a
                rel="noopener"
                target="_blank"
                href={writerPath(user.username)}
                title="Mở trang tác giả trong thẻ mới"
              >
                @{user.username} ↗
              </a>
            ) : (
              <>@{user.username}</>
            )}
          </strong>
          <span>{roles[user.role]}</span>
        </div>
        <button
          disabled={busy}
          className="desk-new"
          onClick={() => select(null)}
        >
          ＋ Bài mới
        </button>
        <DeskList
          user={user}
          busy={busy}
          review={!!review}
          active={active?.id}
          select={select}
        />
        {shelf && (
          <p className="desk-mobile-feedback" role="status">
            {busy
              ? "Đang xử lý…"
              : message ||
                (backup.blocked
                  ? "Không thể giữ bản tạm. Hãy lưu nháp hoặc tải bản .md."
                  : "")}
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
              if (discard(changed))
                run(async () => {
                  await request("logout", {});
                  writeSnapshot(user.username, null);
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
              <>
                {!view && (
                  <button
                    className="desk-split"
                    aria-pressed={split}
                    disabled={busy}
                    onClick={() => setMode(split ? "write" : "split")}
                  >
                    <svg
                      aria-hidden
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                      stroke="currentColor"
                      fill="none"
                      strokeWidth="1.4"
                    >
                      <rect x="1" y="2.5" width="16" height="13" rx="1" />
                      <path d="M9 3v12" />
                    </svg>
                    {split ? "Một cột" : "Song song"}
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (!view)
                      restore.current = {
                        scroll: source.current?.scrollTop ?? 0,
                      };
                    setMode(view ? "write" : "preview");
                  }}
                >
                  {view ? "Chỉnh sửa" : "Xem trước"}
                </button>
              </>
            )}
          </div>
        </div>
        {(view || !writable) && (
          <Proof
            key={sessionKey}
            value={text}
            busy={busy}
            jump={writable ? revise : undefined}
          />
        )}
        {writable && (
          <section className="desk-sheet desk-inputs" hidden={view}>
            <Manuscript
              ref={source}
              key={sessionKey}
              value={draft}
              busy={busy}
              change={(next) => {
                edit(next);
                if (!conflict) setMessage("");
              }}
            />
          </section>
        )}
        <div className="desk-metrics">
          <span>
            {words} từ · {text.body.length.toLocaleString("vi-VN")} / 50.000 ký
            tự
          </span>
          {!review && (
            <button
              disabled={!text.body && !text.title}
              onClick={() => downloadDraft(text)}
              aria-label="Tải bản thảo Markdown"
            >
              ↓ .md
            </button>
          )}
        </div>
        <p role="status" className="desk-notice">
          {busy
            ? "Đang xử lý…"
            : message ||
              (backup.blocked
                ? "Không thể giữ bản tạm. Hãy lưu nháp hoặc tải bản .md."
                : "")}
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
      {split && writable && (
        <div className="desk-paper desk-print">
          <Proof value={draft} busy={busy} source={source} jump={revise} />
        </div>
      )}
    </div>
  );
}
