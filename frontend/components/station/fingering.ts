import { keyX, sharp } from "./keyboard";

type Note = { key: number; at: number; lift: number; left: boolean };
export type Grip = {
  at: number;
  lift: number;
  x: number;
  black: number;
  pads: { key: number; x: number; notes: Note[] }[];
};
export type Fingering = Grip[][];

// Fingers run from little finger to thumb on either hand. Keep the same
// support through rolled chords and repeated notes under a held bass.
export function fingerScore(notes: Note[]): Fingering {
  return [false, true].map((left) => {
    const side = left ? 1 : -1;
    const blocks: Note[][] = [];
    let until = -Infinity;
    for (const n of notes) {
      if (n.left !== left) continue;
      if (n.at >= until) blocks.push([]);
      blocks[blocks.length - 1].push(n);
      until = Math.max(until, n.lift);
    }
    // Pack short consecutive runs under one wrist if they fit without a stretch.
    const groups: Note[][] = [];
    for (const block of blocks) {
      const prev = groups.at(-1);
      if (
        prev &&
        block[0].at - prev[0].at < 1.5 &&
        block[0].at - Math.max(...prev.map((n) => n.lift)) < 0.16
      ) {
        const keys = new Set([...prev, ...block].map((n) => n.key));
        if (keys.size <= 5 && Math.max(...keys) - Math.min(...keys) <= 12) {
          prev.push(...block);
          continue;
        }
      }
      groups.push(block);
    }
    const grips = groups.map((group) => {
      const keys = [...new Set(group.map((n) => n.key))].sort(
        (a, b) => side * (a - b),
      );
      const outer = keyX(keys[0]),
        inner = keyX(keys[keys.length - 1]);
      const span = Math.abs(outer - inner);
      const slots: number[] = [];
      for (let j = 0; j < keys.length; j++) {
        const u = span ? Math.abs(keyX(keys[j]) - outer) / span : 0.5;
        const spread = Math.min(
          4,
          Math.max(keys.length - 1, Math.round(span / 0.024)),
        );
        const slot = Math.round(2 + (u - 0.5) * spread);
        slots.push(
          Math.min(
            5 - keys.length + j,
            Math.max(slot, (slots.at(-1) ?? -1) + 1),
          ),
        );
      }
      // Interpolate unplayed fingers between their neighbours, allowing
      // more abduction between thumb and index than between the long fingers.
      const pos = [0, 1, 2, 3, 4.65];
      const pads = pos.map((p, i) => {
        const j = slots.indexOf(i);
        const key = keys[j] ?? 0;
        let x = keyX(key);
        if (!key) {
          const next = slots.findIndex((k) => k > i);
          if (next === 0) x = outer + side * (pos[slots[0]] - p) * 0.018;
          else if (next < 0)
            x = inner - side * (p - pos[slots.at(-1)!]) * 0.018;
          else {
            const a = slots[next - 1],
              b = slots[next];
            const l = keyX(keys[next - 1]),
              r = keyX(keys[next]);
            x = l + ((r - l) * (p - pos[a])) / (pos[b] - pos[a]);
          }
        }
        return { key, x, notes: group.filter((n) => n.key === key) };
      });
      return {
        at: group[0].at,
        lift: Math.max(...group.map((n) => n.lift)),
        x: pads[2].x,
        black: keys.filter(sharp).length / keys.length,
        pads,
      };
    });
    // Allow a real lift and transfer before the next downstroke. Only
    // release the key; the scheduled sound and damper are unchanged.
    for (let i = 1; i < grips.length; i++) {
      const a = grips[i - 1],
        b = grips[i];
      const distance = Math.abs(a.x - b.x);
      const leave = b.at - Math.min(0.21, 0.089 + distance * 0.52);
      if (a.lift <= leave) continue;
      for (const note of groups[i - 1])
        note.lift = Math.min(note.lift, Math.max(note.at + 0.085, leave));
      a.lift = Math.max(...groups[i - 1].map((n) => n.lift));
    }
    return grips;
  });
}
