import { useEffect, useState } from "react";
import {
  downloadDraft,
  readSnapshot,
  writeSnapshot,
  type Draft,
  type Snapshot,
} from "./draft-cache";
import "./backup.css";

// Mount only after /me has identified the writer. Keep at most one unsaved
// edit per writer in this tab. Never copy the review queue to web storage.
export function useBackup(
  username: string,
  draft: Draft,
  dirty: boolean,
  source: { id: number; updated: number } | null,
) {
  const [pending, setPending] = useState(() => readSnapshot(username));
  const [blocked, setBlocked] = useState(false);
  const id = source?.id;
  const updated = source?.updated;
  useEffect(() => {
    if (pending) return;
    if (!dirty) {
      writeSnapshot(username, null);
      setBlocked(false);
      return;
    }
    const record: Snapshot = {
      ...draft,
      origin: id && updated ? { id, updated } : null,
    };
    const flush = () => setBlocked(!writeSnapshot(username, record));
    function hidden() {
      if (document.hidden) flush();
    }
    const timer = window.setTimeout(flush, 350);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [username, dirty, draft, id, updated, pending]);
  return { pending, blocked, finish: () => setPending(null) };
}

export function Backup({
  snapshot,
  busy,
  resume,
  discard,
}: {
  snapshot: Snapshot;
  busy: boolean;
  resume: () => void;
  discard: () => void;
}) {
  return (
    <div className="desk-gate">
      <section
        className="desk-paper desk-backup"
        aria-labelledby="resume-title"
      >
        <p className="desk-tag">Bản tạm trong thẻ này</p>
        <h1 id="resume-title">Viết tiếp?</h1>
        <div className="desk-excerpt">
          <strong>{snapshot.title.trim() || "Chưa có tiêu đề"}</strong>
          <p>{snapshot.body.slice(0, 320)}</p>
        </div>
        <p>
          {snapshot.origin
            ? "Nếu bài trên máy chủ đã thay đổi, phần bạn viết sẽ mở thành bản sao."
            : "Khôi phục để tiếp tục viết bài chưa lưu."}
        </p>
        <button className="desk-primary" disabled={busy} onClick={resume}>
          {busy ? "Đang mở…" : "Khôi phục bản thảo"}
        </button>
        <div>
          <button disabled={busy} onClick={() => downloadDraft(snapshot)}>
            Tải bản .md
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Xóa bản tạm trong thẻ này?")) discard();
            }}
          >
            Bỏ bản tạm
          </button>
        </div>
      </section>
    </div>
  );
}
