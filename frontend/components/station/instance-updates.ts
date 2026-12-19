import type { InstancedBufferAttribute } from "three";

// One writer per attribute. A hidden mesh or another camera pass can
// postpone an upload. Keep the union until Three consumes the range.
export function instanceUpdates(attribute: InstancedBufferAttribute) {
  const dirty = { start: 0, count: 0 };
  const stride = attribute.itemSize;
  return (first: number, last: number) => {
    if (last < first) return;
    const start = first * stride,
      end = (last + 1) * stride;
    if (attribute.updateRanges.length) {
      const to = Math.max(end, dirty.start + dirty.count);
      dirty.start = Math.min(start, dirty.start);
      dirty.count = to - dirty.start;
    } else {
      dirty.start = start;
      dirty.count = end - start;
      attribute.updateRanges.push(dirty);
    }
    attribute.needsUpdate = true;
  };
}
