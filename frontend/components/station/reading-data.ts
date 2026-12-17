// Only public IDs and positions. Don't persist titles, snippets, search
// queries, URLs, or anything from the private Studio draft preview.
export type Anchor = { block: number; fraction: number; fingerprint: number };
export type ReadingMark = Anchor & {
  slug: string;
  percent: number;
  at: number;
};
export type ReadingLog = { enabled: boolean; marks: ReadingMark[] };
export const limit = 48;
const integer = (n: unknown, max: number): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;
function slugId(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 180) return false;
  if (value.startsWith("community:"))
    return (
      /^community:[1-9]\d*$/.test(value) &&
      Number.isSafeInteger(Number(value.slice(10)))
    );
  return /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(value);
}
function decode(row: unknown): ReadingMark | null {
  if (!row || typeof row !== "object") return null;
  const { slug, percent, at, block, fraction, fingerprint } =
    row as Partial<ReadingMark>;
  if (
    !slugId(slug) ||
    !integer(percent, 100) ||
    !percent ||
    !integer(at, 8.64e15) ||
    !at ||
    !integer(block, 1e6) ||
    !integer(fingerprint, 0xffffffff) ||
    typeof fraction !== "number" ||
    !Number.isFinite(fraction) ||
    fraction < 0 ||
    fraction > 1
  )
    return null;
  return { slug, percent, at, block, fraction, fingerprint };
}
export function parseLog(raw: string | null): ReadingLog {
  const empty = { enabled: true, marks: [] };
  if (!raw || raw.length > 64000) return empty;
  try {
    const input = JSON.parse(raw);
    const enabled = input?.enabled !== false;
    if (!Array.isArray(input?.marks)) return { enabled, marks: [] };
    const marks: ReadingMark[] = [];
    const seen = new Set<string>();
    for (const value of input.marks) {
      const entry = decode(value);
      if (!entry || seen.has(entry.slug)) continue;
      seen.add(entry.slug);
      marks.push(entry);
      if (marks.length === limit) break;
    }
    return { enabled, marks };
  } catch {
    return empty;
  }
}
// A pending timer in an old tab must not bring back an erased entry,
// overwrite the newer position, or downgrade a completed article.
export function advanceLog(
  log: ReadingLog,
  mark: ReadingMark,
  expected: number | undefined,
) {
  const previous = log.marks.find((m) => m.slug === mark.slug);
  if (!log.enabled || previous?.at !== expected || previous?.percent === 100)
    return log;
  const next = decode(mark);
  if (!next) return log;
  const remaining = log.marks.filter((m) => m.slug !== mark.slug);
  return { ...log, marks: [next, ...remaining.slice(0, limit - 1)] };
}

export function readingPercent(
  top: number,
  bottom: number,
  height: number,
  offset: number,
) {
  if (bottom <= height + 2) return 100;
  const consumed = (offset - top) / Math.max(1, bottom - top - height + offset);
  return Math.min(99, Math.max(0, Math.round(consumed * 100)));
}

// The marker refers to a content block, not the height of a device. Include
// a compact checksum so an edit above a paragraph can be reconciled.
export function fingerprint(el: Element) {
  const text = el.textContent ?? "";
  const sample = el.tagName + ":" + text.length + ":" + text.slice(0, 72);
  let hash = 2166136261;
  for (let i = 0; i < sample.length; i++)
    hash = Math.imul(hash ^ sample.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function readingLine() {
  return (
    parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) ||
    112
  );
}
export function captureAnchor(blocks: Element[], line: number): Anchor | null {
  if (!blocks.length) return null;
  let low = 0,
    high = blocks.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (blocks[mid].getBoundingClientRect().top <= line) low = mid;
    else high = mid;
  }
  const el = blocks[low],
    box = el.getBoundingClientRect();
  const span =
    (blocks[low + 1]?.getBoundingClientRect().top ?? box.bottom) - box.top;
  const ratio = Math.min(1, Math.max(0, (line - box.top) / Math.max(1, span)));
  return {
    block: low,
    fraction: Math.round(ratio * 10000) / 10000,
    fingerprint: fingerprint(el),
  };
}
export function locateBlock(blocks: Element[], place: Anchor) {
  const old = place.block;
  if (blocks[old] && fingerprint(blocks[old]) === place.fingerprint) return old;
  // A major rewrite is better served by proportional progress than by an
  // unrelated block. Bound text reads even for very long community posts.
  for (let d = 1; d <= 24; d++) {
    for (const i of [old - d, old + d]) {
      if (blocks[i] && fingerprint(blocks[i]) === place.fingerprint) return i;
    }
  }
  return -1;
}
export function anchorOffset(
  blocks: Element[],
  index: number,
  fraction: number,
) {
  const box = blocks[index].getBoundingClientRect();
  const end = blocks[index + 1]?.getBoundingClientRect().top ?? box.bottom;
  return box.top + Math.max(0, end - box.top) * fraction;
}
export function readingBlocks(prose: HTMLElement) {
  const body = prose.querySelector(":scope > .community") ?? prose;
  return Array.from(body.children).filter(
    (el) => !el.matches("style,script,link,template"),
  );
}
