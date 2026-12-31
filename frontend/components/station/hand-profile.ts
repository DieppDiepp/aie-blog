// Rest coordinates before the sleeve transform. The mesh, vertex shader
// and keyboard contact solver must use the same pivots and terminal rings.
// Physical scale of the palm's local axes at the keyboard.
export const pianoScale = { height: 0.58, length: 0.83, width: 0.81 };
export const finger = {
  baseY: -0.382,
  outerZ: -0.026,
  spacing: 0.0225,
  length: 0.081,
  crease: 0.037,
  tipX: 0.0067,
  tipZ: 0.0048,
};
export const thumb = {
  offset: 0.018,
  baseY: -0.358,
  baseZ: 0.041,
  length: 0.065,
  tipX: 0.0079,
  tipZ: 0.0059,
};
