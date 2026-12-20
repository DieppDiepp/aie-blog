import * as T from "three";

// All crew textures use four columns, two rows and a top-left canvas origin.
// The UVs held by each mesh address the bottom-left tile. Only the offsets
// change when visible actors are repacked into a shorter instance list.
export function panelIndex(geometry: T.BufferGeometry, capacity: number) {
  const panel = new T.InstancedBufferAttribute(
    new Float32Array(capacity * 2),
    2,
  );
  geometry.setAttribute("panel", panel);
  return (slot: number, tile: number) =>
    panel.setXY(slot, (tile % 4) / 4, tile < 4 ? 0.5 : 0);
}

export function mapPanel(vertex: string, placement = "vMapUv += panel;") {
  return (
    "attribute vec2 panel;\n" +
    vertex.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>\n#ifdef USE_MAP\n ${placement}\n#endif`,
    )
  );
}

export function uploadPanels(geometry: T.BufferGeometry, count: number) {
  for (const attribute of Object.values(geometry.attributes)) {
    if (!(attribute instanceof T.InstancedBufferAttribute)) continue;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
}
