import { lit, metal } from "./parts";

export function finishes() {
  return {
    blue: metal(0x18314a, 0.38, 0.29),
    dark: metal(0x101d2a, 0.38, 0.44),
    gold: metal(0xe5963c, 0.6, 0.26),
    ivory: metal(0xffe2ae, 0.18, 0.38),
    milk: lit(0xffedb7),
    cyan: lit(0x8bfaff),
    red: metal(0xed4512, 0.27, 0.25),
    teal: metal(0x128698, 0.24, 0.27),
    amber: lit(0xff9024),
  };
}
