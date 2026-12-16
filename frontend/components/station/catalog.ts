import type { Entry } from "./zones";

export type Contribution = Entry & {
  storyId: number;
  author: string;
  updated: number;
};

export function storyKey(id: number) {
  return "community:" + id;
}
export function articlePath(entry: Entry) {
  return entry.storyId !== undefined
    ? "/community/" + entry.storyId
    : "/blog/" + entry.slug;
}
export function latestArticle(entries: Entry[]) {
  return entries.reduce<Entry | undefined>(
    (best, entry) =>
      !best || (entry.updated ?? 0) >= (best.updated ?? 0) ? entry : best,
    undefined,
  );
}

// Treat the public endpoint as data, never as a source of URLs or markup.
// Keep MDX slugs distinct from numeric Studio ids, including in saved items.
export function contribution(raw: unknown): Contribution | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, title, author, status, updated, minutes } = raw as Record<
    string,
    unknown
  >;
  if (
    status !== "published" ||
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof title !== "string" ||
    !title.trim() ||
    [...title].length > 180 ||
    typeof author !== "string" ||
    !/^[a-z0-9_]{3,32}$/.test(author) ||
    typeof updated !== "number" ||
    !Number.isSafeInteger(updated) ||
    updated <= 0 ||
    updated > 8.64e15
  )
    return null;
  return {
    slug: storyKey(id),
    storyId: id,
    title: title.trim(),
    author,
    updated,
    minutes:
      typeof minutes === "number" &&
      Number.isSafeInteger(minutes) &&
      minutes > 0
        ? minutes
        : null,
  };
}
export function parseFeed(data: unknown): Contribution[] {
  if (!Array.isArray(data)) throw new TypeError("Danh sách bài không hợp lệ");
  const items = new Map<number, Contribution>();
  for (const raw of data.slice(0, 100)) {
    const item = contribution(raw);
    if (item && !items.has(item.storyId)) items.set(item.storyId, item);
  }
  return [...items.values()].sort(
    (a, b) => b.updated - a.updated || b.storyId - a.storyId,
  );
}

export function fold(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d");
}

export function matchingArticles(articles: Entry[], query: string) {
  const term = fold(query.trim());
  const results = articles
    .map((article, index) => ({ article, number: index + 1 }))
    .filter(({ article }) =>
      fold(
        article.title + (article.author ? " @" + article.author : ""),
      ).includes(term),
    );

  return { term, results };
}
