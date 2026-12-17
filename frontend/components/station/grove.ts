import type { Waypoint } from "./atlas";
import type { Position } from "./movement";
import type { ReadingLog } from "./reading-data";
import type { Entry } from "./zones";

export const grove: Waypoint = { id: "pin", grove: true, x: 0, z: -14.5 };
export function inGrove(p: Position, inside: boolean) {
  // The tree is beyond the deck. Include the lookout as well as the
  // shaded strip by the rail, with hysteresis at the edge of the canopy.
  const x = p.x / (inside ? 5.7 : 5);
  const z = (p.z + 18.4) / (inside ? 5.35 : 4.75);
  return x * x + z * z < 1;
}

// Rotate by local calendar date without shuffling the article order during
// a visit. Prefer new discoveries, then unfinished and completed reads.
export function leafOrder(articles: Entry[], log: ReadingLog, date: Date) {
  const day = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
  const progress = new Map(
    log.enabled ? log.marks.map((mark) => [mark.slug, mark.percent]) : [],
  );
  const ranks = [0, 1, 2].map(() => [] as { entry: Entry; percent?: number }[]);
  for (const entry of articles) {
    const percent = progress.get(entry.slug);
    ranks[percent === undefined ? 0 : percent < 100 ? 1 : 2].push({
      entry,
      percent,
    });
  }
  return ranks.flatMap((group) => {
    const start = group.length ? day % group.length : 0;
    return [...group.slice(start), ...group.slice(0, start)];
  });
}

export type LeafSession = {
  choices: ReturnType<typeof leafOrder>;
  close: () => void;
  send: (entry: Entry) => void;
  place: (x: number, y: number, size: number) => void;
  turn: (amount: number) => void;
  change: (i: number, dir: number) => void;
};
