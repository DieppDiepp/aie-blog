// Keep just the current reading copy. Repeated taps during the shot share a request.
let last: { slug: string; text: Promise<string> } | undefined;
export function loadSheet(slug: string) {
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
