import { frames, synthesize } from "./piano-wave";
self.onmessage = ({ data: key }: MessageEvent<number>) => {
  const data = new Float32Array(frames);
  synthesize(data, key);
  self.postMessage({ key, data }, { transfer: [data.buffer] });
};
