import { type WaveRequest, synthesize } from "./piano-wave";
self.onmessage = ({ data: { key, frames } }: MessageEvent<WaveRequest>) => {
  const data = new Float32Array(frames);
  synthesize(data, key);
  self.postMessage({ key, data }, { transfer: [data.buffer] });
};
