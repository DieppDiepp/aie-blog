import { memo, useMemo, useState } from "react";
import { fold } from "./catalog";
import type { Account, Row } from "./Desk";

export const status = {
  draft: "Nháp",
  pending: "Chờ duyệt",
  published: "Đã đăng",
};
const storyDate = new Intl.DateTimeFormat("vi-VN");

// Keep the list independent of input events in a long manuscript.
export const DeskList = memo(function DeskList({
  user,
  active,
  review,
  busy,
  select,
}: {
  user: Account;
  active?: number;
  review: boolean;
  busy: boolean;
  select: (item: Row, queue: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const term = fold(query.trim());
  const { queue, own } = useMemo(() => {
    const matches = (item: Row) =>
      !term || fold(item.title + " @" + item.author).includes(term);
    return {
      queue: !filter || filter === "queue" ? user.queue.filter(matches) : [],
      own: user.stories.filter(
        (item) => (!filter || item.status === filter) && matches(item),
      ),
    };
  }, [user, term, filter]);
  function collection(title: string, items: Row[], inQueue = false) {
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
              active === item.id && inQueue === review ? "true" : undefined
            }
            disabled={busy}
            onClick={() => select(item, inQueue)}
          >
            <strong>{item.title}</strong>
            <span>
              {inQueue ? "@" + item.author : status[item.status]} ·{" "}
              {storyDate.format(item.updated)}
            </span>
          </button>
        ))}
      </>
    );
  }
  return (
    <>
      {(user.stories.length + user.queue.length > 4 || query || filter) && (
        <div className="desk-finder">
          <input
            type="search"
            value={query}
            autoComplete="off"
            aria-label="Tìm bản thảo"
            placeholder="Tìm bài…"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query && !e.nativeEvent.isComposing) {
                e.stopPropagation();
                e.preventDefault();
                setQuery("");
              }
            }}
          />
          <select
            value={filter}
            aria-label="Lọc trạng thái"
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Tất cả</option>
            {user.role === "editor" && <option value="queue">Cần duyệt</option>}
            {Object.entries(status).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div key={term + "-" + filter} className="desk-list">
        {queue.length > 0 && collection("Cần duyệt", queue, true)}
        {own.length > 0 && collection("Bài của tôi", own)}
        {!queue.length && !own.length && (
          <p role="status">
            {term || filter
              ? "Không tìm thấy bản thảo."
              : "Bản thảo bạn lưu sẽ hiện ở đây."}
          </p>
        )}
      </div>
    </>
  );
});
