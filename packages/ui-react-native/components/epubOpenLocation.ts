import type { EpubReadingMode } from "@papyrus-sdk/types";

export type EpubOpenLocation = { cfi: string; mode?: EpubReadingMode };

const openLocations = new WeakMap<object, EpubOpenLocation>();

/**
 * Where the next EPUB this engine loads opens: the reader's saved CFI and
 * mode. The Viewer adds it to the engine's load request, so the runtime shows
 * that page first instead of the book's start followed by a jump. It is used
 * once; pass null to clear it. Same effect as `epubLocation` on the load
 * request, for engines that do not forward that field.
 */
export function setEpubOpenLocation(engine: object, location: EpubOpenLocation | null): void {
  if (location && typeof location.cfi === "string" && location.cfi) openLocations.set(engine, location);
  else openLocations.delete(engine);
}

/** The bridge message with the engine's open location added to an EPUB load. */
export function withEpubOpenLocation(engine: object, message: string): string {
  const location = openLocations.get(engine);
  if (!location || !message.includes('"load"')) return message;
  let parsed: { kind?: unknown; payload?: Record<string, unknown> };
  try {
    parsed = JSON.parse(message);
  } catch {
    return message;
  }
  const payload = parsed?.payload;
  if (parsed?.kind !== "load" || !payload || payload.type !== "epub") return message;
  openLocations.delete(engine);
  if (typeof payload.epubCfi === "string" && payload.epubCfi) return message;
  return JSON.stringify({
    ...parsed,
    payload: { ...payload, epubCfi: location.cfi, ...(location.mode ? { epubMode: location.mode } : {}) },
  });
}
