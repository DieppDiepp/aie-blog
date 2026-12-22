import { paintDeck } from "./deck-paint";
import { paper } from "./paint-paper";
import { evergreen, spray, trailingFlowers } from "./garden-paint";
import { panorama } from "./sky-paint";

export const sizes = {
  sky: [3072, 1280],
  fern: [512, 512],
  flame: [512, 512],
  olive: [512, 512],
  needles: [256, 256],
  vines: [576, 576],
  deck: [2048, 2048],
} as const;
export type Sheet = keyof typeof sizes;
export const sheets = Object.keys(sizes) as Sheet[];
const seed = { fern: 354, flame: 291, olive: 791 };

export function paint(id: Sheet) {
  const [width, height] = sizes[id];
  const brush = paper(width, height);
  if (id === "sky") panorama(brush);
  else if (id === "needles") evergreen(brush);
  else if (id === "vines") trailingFlowers(brush);
  else if (id === "deck") paintDeck(brush);
  else spray(brush, seed[id], id === "flame");
  return brush.canvas;
}
