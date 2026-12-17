"use client";
import { useMemo, useSyncExternalStore } from "react";
import {
  advanceLog,
  parseLog,
  type ReadingMark,
  type ReadingLog,
} from "./reading-data";
export type { ReadingMark } from "./reading-data";

export const readingKey = "aie.reading.progress.v1";
const key = readingKey;
const change = "aie:reading-progress";
function read() {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
export function readingSnapshot() {
  return parseLog(read());
}
function subscribe(refresh: () => void) {
  function update(event: StorageEvent) {
    if (event.key === null || event.key === key) refresh();
  }
  window.addEventListener(change, refresh);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(change, refresh);
    window.removeEventListener("storage", update);
  };
}
export function useReadingLog() {
  const raw = useSyncExternalStore<string | null>(subscribe, read, () => null);
  return useMemo(() => ({ ...parseLog(raw), ready: raw !== null }), [raw]);
}
function write(log: ReadingLog) {
  try {
    localStorage.setItem(key, JSON.stringify(log));
    window.dispatchEvent(new Event(change));
    return true;
  } catch {
    return false;
  }
}
export function forgetReading(slug?: string) {
  const log = parseLog(read());
  return write({
    ...log,
    marks: slug ? log.marks.filter((m) => m.slug !== slug) : [],
  });
}
export function setTracking(enabled: boolean) {
  return write({ ...parseLog(read()), enabled });
}
export function snapshot(slug: string) {
  const log = parseLog(read());
  return { enabled: log.enabled, mark: log.marks.find((m) => m.slug === slug) };
}
export function rememberReading(
  mark: ReadingMark,
  expected: number | undefined,
) {
  const current = parseLog(read());
  const next = advanceLog(current, mark, expected);
  return next !== current && write(next);
}
