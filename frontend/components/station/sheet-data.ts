import { contribution } from "./catalog";

// Community articles can be withdrawn. Always recheck publication and
// identity when opening the sheet and never retain them in the MDX cache.
async function publicSheet(slug: string) {
  const id = slug.slice("community:".length);
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw new Error("Unexpected story");
  const res = await fetch("/api/studio/public/" + id, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error("Unavailable");
  const raw = await res.json();
  if (contribution(raw)?.slug !== slug || typeof raw.body !== "string")
    throw new Error("Unexpected public copy");
  return raw.body as string;
}

// Keep just the current reading copy. Repeated taps during the shot share a request.
let last: { slug: string; text: Promise<string> } | undefined;
export function loadSheet(slug: string) {
  if (slug.startsWith("community:")) return publicSheet(slug);
  if (last?.slug === slug) return last.text;
  const text = fetch("/api/journal/" + encodeURIComponent(slug), {
    signal: AbortSignal.timeout(12000),
  }).then(async (res) => {
    if (!res.ok) throw new Error("Unavailable");
    const copy = await res.json();
    if (copy?.slug !== slug || typeof copy.body !== "string")
      throw new Error("Unexpected reading copy");
    return copy.body as string;
  });
  last = { slug, text };
  text.catch(() => {
    if (last?.text === text) last = undefined;
  });
  return text;
}
