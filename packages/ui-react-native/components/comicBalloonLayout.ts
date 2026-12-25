export type BalloonRect = { x: number; y: number; width: number; height: number };

const SIDE_MARGIN = 20;
/** Room for the status bar above and the action below. */
const VERTICAL_MARGIN = 72;
const MAX_HEIGHT_RATIO = 0.5;
/** Beyond this a small scan only gets blurrier. */
const MAX_ENLARGEMENT = 7;

const clamp = (value: number, min: number, max: number) =>
  max < min ? (min + max) / 2 : Math.min(max, Math.max(min, value));

/** Where the enlarged balloon goes: as wide as fits, next to where it was. */
export const getBalloonTarget = (
  source: BalloonRect,
  container: { width: number; height: number }
): BalloonRect | null => {
  if (!(source.width > 0 && source.height > 0 && container.width > 0 && container.height > 0)) return null;
  const scale = Math.min(
    (container.width - SIDE_MARGIN * 2) / source.width,
    (container.height * MAX_HEIGHT_RATIO) / source.height,
    MAX_ENLARGEMENT
  );
  if (!(scale > 0)) return null;
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    x: clamp(source.x + source.width / 2 - width / 2, SIDE_MARGIN, container.width - SIDE_MARGIN - width),
    y: clamp(source.y + source.height / 2 - height / 2, VERTICAL_MARGIN, container.height - VERTICAL_MARGIN - height),
    width,
    height,
  };
};
