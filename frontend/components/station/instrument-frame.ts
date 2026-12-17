export type InstrumentFrame = {
  width: number;
  height: number;
  x: number;
  y: number;
};

// Measured only when docking or resizing. Matches the transparent opening
// between the controls, including the offset above the phone's bottom sheet.
export function measureInstrument(
  canvas: HTMLCanvasElement,
  article = false,
): InstrumentFrame | undefined {
  const target = canvas.parentElement?.querySelector(
    article ? ".st-paper-view" : ".st-lab-view,.st-sky-view,.st-book-view",
  );
  if (!target) return;
  const view = target.getBoundingClientRect(),
    screen = canvas.getBoundingClientRect();
  if (!view.width || !view.height || !screen.width || !screen.height) return;
  return {
    width: view.width / screen.width,
    height: view.height / screen.height,
    x: (view.left - screen.left + view.width / 2) / screen.width,
    y: (view.top - screen.top + view.height / 2) / screen.height,
  };
}

export type BookPose = { turn: number; angle: number; read?: number };
export type InstrumentSample =
  | import("./lab-scene").LabSample
  | BookPose
  | number;
export type BookPort = {
  imprint: (page: HTMLElement, turning?: boolean) => void;
  draw: (pose: BookPose) => void;
};
export type SkyPort = { draw: (position: number) => void };
