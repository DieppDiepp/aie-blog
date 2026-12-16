export type Draft = { title: string; body: string };
export type Snapshot = Draft & {
  // A local edit is never a server revision or a review decision.
  origin: { id: number; updated: number } | null;
};
const prefix = "aie.studio.tab.v1.";

export function readSnapshot(username: string): Snapshot | null {
  try {
    const raw = sessionStorage.getItem(prefix + username);
    if (!raw) return null;
    const { title, body, origin } = JSON.parse(raw);
    if (
      typeof title !== "string" ||
      typeof body !== "string" ||
      title.length > 360 ||
      body.length > 100000 ||
      [...title].length > 180 ||
      [...body].length > 50000 ||
      (!title && !body && !origin)
    )
      return null;
    return {
      title,
      body,
      origin:
        origin &&
        Number.isSafeInteger(origin.id) &&
        origin.id > 0 &&
        Number.isSafeInteger(origin.updated) &&
        origin.updated > 0
          ? { id: origin.id, updated: origin.updated }
          : null,
    };
  } catch {
    return null;
  }
}
export function writeSnapshot(username: string, snapshot: Snapshot | null) {
  try {
    if (snapshot)
      sessionStorage.setItem(prefix + username, JSON.stringify(snapshot));
    else sessionStorage.removeItem(prefix + username);
    return true;
  } catch {
    return false;
  }
}

export function downloadDraft({ title, body }: Draft) {
  const url = URL.createObjectURL(
    new Blob(["# " + title + "\n\n" + body], {
      type: "text/markdown;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = (title.trim() || "ban-thao") + ".md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
