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
export type LabPort = {
  draw: (sample: LabSample) => void;
};
// On release keep the ball's relative time while the launch angle returns
// to the engraving on the carriage. Only used for the short reverse shot.
export function returnSample(
  last: LabSample,
  focus: number,
  preview: number,
): LabSample {
  const f = flight(
    38 + (last.f.angle - 38) * focus,
    25 + (last.f.speed - 25) * focus,
  );
  const other =
    last.other && focus > 0
      ? flight(
          f.angle + (last.other.angle - f.angle) * focus,
          f.speed + (last.other.speed - f.speed) * focus,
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
