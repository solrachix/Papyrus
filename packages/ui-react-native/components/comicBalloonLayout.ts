export type BalloonRect = { x: number; y: number; width: number; height: number };

const SIDE_MARGIN = 20;
/** Room for the status bar above, and for a message and the actions below. */
const TOP_MARGIN = 72;
const BOTTOM_MARGIN = 152;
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
    y: clamp(source.y + source.height / 2 - height / 2, TOP_MARGIN, container.height - BOTTOM_MARGIN - height),
    width,
    height,
  };
};

export type BalloonTextLine = { text: string; x: number; y: number; width: number };
export type BalloonTextLayout = { fontSize: number; lineHeight: number; lines: BalloonTextLine[] };

const MAX_FONT = 34;
const MIN_FONT = 10;
const LINE_HEIGHT = 1.18;
/** A slice counts as part of the body of the balloon, not of its tail, from here. */
const BODY_WIDTH = 0.45;
/** Lines on one axis read better than letters larger than this with each line on its own. */
const CENTRED_FONT = 0.7;

/** Width of the text in ems, rounded up: the font is the system's, in bold. */
export const estimateTextWidth = (text: string): number => {
  let width = 0;
  for (const letter of text) {
    if (/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(letter)) width += 1.02;
    else if (/[mwMW@%—]/.test(letter)) width += 0.93;
    else if (/[ilIjtfr.,:;!'’|()\s]/.test(letter)) width += 0.37;
    else if (/\p{Lu}/u.test(letter)) width += 0.74;
    else width += 0.61;
  }
  return width;
};

/**
 * Sets `text` in the free paper of a balloon, in the largest size that fits, each
 * line as wide as the balloon is there. `rows` are the free left and right limits
 * of equal horizontal slices, as fractions of the width. Null when it does not fit.
 */
export const layoutBalloonText = (
  text: string,
  rows: readonly number[],
  size: { width: number; height: number }
): BalloonTextLayout | null => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const slices = Math.floor(rows.length / 2);
  if (words.length === 0 || slices === 0 || !(size.width > 0 && size.height > 0)) return null;
  const left = (row: number) => rows[row * 2] ?? 0;
  const right = (row: number) => rows[row * 2 + 1] ?? 0;
  const wide = (row: number) => Math.max(0, right(row) - left(row));

  // The body: the widest run of slices, without the tail.
  let widest = 0;
  for (let row = 0; row < slices; row += 1) widest = Math.max(widest, wide(row));
  if (widest <= 0) return null;
  let body = { from: 0, to: 0 };
  for (let row = 0, from = -1; row <= slices; row += 1) {
    const inside = row < slices && wide(row) >= widest * BODY_WIDTH;
    if (inside && from < 0) from = row;
    if (!inside && from >= 0) {
      if (row - from > body.to - body.from) body = { from, to: row };
      from = -1;
    }
  }
  const slice = size.height / slices;
  const top = body.from * slice;
  const bottom = body.to * slice;
  const middle = (top + bottom) / 2;
  // The middle of the paper, where the lines are centred.
  let axis = 0;
  let room = 0;
  for (let row = body.from; row < body.to; row += 1) {
    axis += ((left(row) + right(row)) / 2) * wide(row);
    room += wide(row);
  }
  axis /= room;

  const place = (fontSize: number, count: number, centred: boolean): BalloonTextLine[] | null => {
    const lineHeight = fontSize * LINE_HEIGHT;
    const start = middle - (count * lineHeight) / 2;
    if (start < top || start + count * lineHeight > bottom) return null;
    const lines: BalloonTextLine[] = [];
    let next = 0;
    for (let line = 0; line < count; line += 1) {
      const y = start + line * lineHeight;
      let from = 0;
      let to = 1;
      const last = Math.min(slices - 1, Math.floor((y + lineHeight * 0.92) / slice));
      for (let row = Math.max(0, Math.floor((y + lineHeight * 0.08) / slice)); row <= last; row += 1) {
        from = Math.max(from, left(row));
        to = Math.min(to, right(row));
      }
      if (centred) {
        const half = Math.max(0, Math.min(axis - from, to - axis));
        from = axis - half;
        to = axis + half;
      }
      const width = (to - from) * size.width;
      let content = "";
      while (next < words.length) {
        const longer = content ? `${content} ${words[next]}` : words[next]!;
        if (estimateTextWidth(longer) * fontSize > width) break;
        content = longer;
        next += 1;
      }
      if (!content) return null;
      lines.push({ text: content, x: from * size.width, y, width });
      if (next === words.length) return line === count - 1 ? lines : null;
    }
    return null;
  };

  const largest = (centred: boolean): BalloonTextLayout | null => {
    for (let fontSize = Math.min(MAX_FONT, Math.floor((bottom - top) / LINE_HEIGHT)); fontSize >= MIN_FONT; fontSize -= 1) {
      const most = Math.min(words.length, Math.floor((bottom - top) / (fontSize * LINE_HEIGHT)));
      for (let count = 1; count <= most; count += 1) {
        const lines = place(fontSize, count, centred);
        if (lines) return { fontSize, lineHeight: fontSize * LINE_HEIGHT, lines };
      }
    }
    return null;
  };
  const centred = largest(true);
  if (centred?.fontSize === MAX_FONT) return centred;
  const free = largest(false);
  return centred && (!free || centred.fontSize >= free.fontSize * CENTRED_FONT) ? centred : free;
};

/** Black or white, whichever reads on the paper. */
export const inkFor = (paper: string): string => {
  const value = Number.parseInt(paper.replace("#", ""), 16);
  if (!Number.isFinite(value)) return "#111111";
  const light = ((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114;
  return light > 125 ? "#111111" : "#ffffff";
};
