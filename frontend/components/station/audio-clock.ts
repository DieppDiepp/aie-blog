// Snapshot once per voice line or piano piece. A device change must not
// jump a gesture mid-phrase. Audio nodes still start on the context clock.
export function speakerDelay(ctx: AudioContext) {
  return Math.min(0.4, latency(ctx.baseLatency) + latency(ctx.outputLatency));
}
function latency(seconds: number) {
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}
