import { cache } from "react";
import { notFound } from "next/navigation";
import { validHandle, writerPage } from "@/components/station/writers";

// Only anonymous reads to fixed public routes. Do not forward a Studio
// session, keep a shared cache, or turn an API outage into an empty index.
async function read(path: string) {
  const base = process.env.API_URL || "http://127.0.0.1:8000";
  return fetch(base + "/studio/writers" + path, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4500),
  });
}
export async function directory(page: number, term: string) {
  try {
    const result = await read(
      "?" + new URLSearchParams({ page: String(page), q: term }),
    );
    if (!result.ok) return null;
    return writerPage(await result.json(), page);
  } catch {
    return null;
  }
}
export const publications = cache(async (name: string, page: number) => {
  if (!validHandle(name)) notFound();
  const result = await read("/" + name + "?page=" + page).catch(() => null);
  if (result?.status === 404) notFound();
  if (!result?.ok) return null;
  try {
    return writerPage(await result.json(), page, name);
  } catch {
    return null;
  }
});
