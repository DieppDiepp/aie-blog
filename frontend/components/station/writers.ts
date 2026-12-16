import { contribution, fold, type Contribution } from "./catalog";

export type WriterSummary = { author: string; count: number; updated: number };
export type WriterPage<T> = { items: T[]; page: number; total: number };
export const writerPageSize = 20;
export function validHandle(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]{3,32}$/.test(value);
}
export function writerPath(name: string) {
  if (!validHandle(name)) throw new Error("Tên tác giả không hợp lệ");
  // Studio handles never resolve to an editorial profile, even on exact matches.
  return "/authors/studio/" + name;
}
export function pageNumber(input: unknown) {
  return typeof input === "string" && /^[1-9][0-9]{0,5}$/.test(input)
    ? Number(input)
    : 1;
}
export function writerFilter(input: unknown) {
  if (typeof input !== "string") return "";
  const term = fold(input.trim().replace(/^@/, ""));
  return /^[a-z0-9_]{0,32}$/.test(term) ? term : null;
}
function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
// Fail closed on malformed or mixed pages. Sharing a URL with a draft id
// or a different author must never put it on a public portfolio.
export function writerPage(
  value: unknown,
  page: number,
  username: string,
): WriterPage<Contribution>;
export function writerPage(
  value: unknown,
  page: number,
): WriterPage<WriterSummary>;
export function writerPage(value: unknown, page: number, username?: string) {
  const invalid = () => {
    throw new TypeError("Danh mục tác giả không hợp lệ");
  };
  if (!value || typeof value !== "object") return invalid();
  const {
    items,
    page: received,
    total,
    author,
  } = value as Record<string, unknown>;
  if (
    !Array.isArray(items) ||
    received !== page ||
    (total !== 0 && !validCount(total)) ||
    items.length > writerPageSize ||
    items.length > total
  )
    return invalid();
  const handles = new Set<string>();
  const posts = new Set<number>();
  if (username !== undefined) {
    if (!validHandle(username) || author !== username || !total)
      return invalid();
    return {
      page,
      total,
      items: items.map((raw) => {
        const post = contribution(raw);
        if (!post || post.author !== username || posts.has(post.storyId))
          return invalid();
        posts.add(post.storyId);
        return post;
      }),
    };
  }
  return {
    page,
    total,
    items: items.map((raw) => {
      if (!raw || typeof raw !== "object") return invalid();
      const { author, count, updated } = raw;
      if (
        !validHandle(author) ||
        !validCount(count) ||
        !validCount(updated) ||
        updated > 8640000000000000 ||
        handles.has(author)
      )
        return invalid();
      handles.add(author);
      return { author, count, updated } as WriterSummary;
    }),
  };
}
