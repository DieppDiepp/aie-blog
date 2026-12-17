import { flight, layout, type Flight, type Layout } from "./physics";

// The dialog sends samples to the instrument already attached to the building.
// It owns no renderer, animation loop, geometry, or GPU resources.
export type LabSample = {
  f: Flight;
  other?: Flight;
  fit: Layout;
  time: number;
  yaw: number;
};
export const labYaw = -0.115;
export const labExample = flight(38, 25);
export const labPair = flight(90 - labExample.angle, labExample.speed);
export type LabPort = {
  readonly reference?: Flight;
  draw: (sample: LabSample) => void;
};
// On release keep the ball's relative time while the launch angle returns
// to the engraving on the carriage. Only used for the short reverse shot.
export function returnSample(
  last: LabSample,
  focus: number,
  preview: number,
  reference?: Flight,
): LabSample {
  const f = flight(
    labExample.angle + (last.f.angle - labExample.angle) * focus,
    labExample.speed + (last.f.speed - labExample.speed) * focus,
  );
  const start = reference ?? f,
    end = last.other ?? f;
  const other =
    (focus > 0 && last.other) || (focus < 1 && reference)
      ? flight(
          start.angle + (end.angle - start.angle) * focus,
          start.speed + (end.speed - start.speed) * focus,
        )
      : undefined;
  const fraction = last.time / last.f.duration;
  return {
    f,
    other,
    fit: layout(f, other),
    time: f.duration * (preview + (fraction - preview) * focus),
    yaw: labYaw + (last.yaw - labYaw) * focus,
  };
}
