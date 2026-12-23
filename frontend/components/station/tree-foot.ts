// In tree space zero is +Z, increasing towards +X. Both the raised
// collar and the exposed roots on the deck use this bearing.
export function rootBearing(a: number, variant: number, row = 1) {
  return a + (2 - row) * 0.115 + 0.075 * Math.sin(2 * a + variant);
}
