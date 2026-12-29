import { describe, expect, it } from "vitest";
import { setEpubOpenLocation, withEpubOpenLocation } from "./epubOpenLocation";

const load = (payload: Record<string, unknown>) => JSON.stringify({ id: "1", kind: "load", payload });

describe("EPUB open location", () => {
  it("adds the saved place to the next EPUB load only", () => {
    const engine = {};
    setEpubOpenLocation(engine, { cfi: "epubcfi(/6/10!/4/2)", mode: "paged" });
    expect(JSON.parse(withEpubOpenLocation(engine, load({ type: "epub", documentSessionId: "s" }))).payload)
      .toMatchObject({ epubCfi: "epubcfi(/6/10!/4/2)", epubMode: "paged" });
    expect(JSON.parse(withEpubOpenLocation(engine, load({ type: "epub" }))).payload).not.toHaveProperty("epubCfi");
  });

  it("leaves other messages, other documents and other engines alone", () => {
    const engine = {};
    setEpubOpenLocation(engine, { cfi: "epubcfi(/6/10!/4/2)" });
    const theme = JSON.stringify({ id: "t", kind: "set-epub-theme", payload: { theme: "load" } });
    expect(withEpubOpenLocation(engine, theme)).toBe(theme);
    expect(withEpubOpenLocation({}, load({ type: "epub" }))).toBe(load({ type: "epub" }));
    expect(withEpubOpenLocation(engine, load({ type: "text" }))).toBe(load({ type: "text" }));
    expect(JSON.parse(withEpubOpenLocation(engine, load({ type: "epub" }))).payload.epubCfi).toBe("epubcfi(/6/10!/4/2)");
  });

  it("keeps a place the engine already sent and clears on null", () => {
    const engine = {};
    setEpubOpenLocation(engine, { cfi: "epubcfi(/6/4!/4)" });
    expect(JSON.parse(withEpubOpenLocation(engine, load({ type: "epub", epubCfi: "epubcfi(/6/8!/4)" }))).payload.epubCfi).toBe("epubcfi(/6/8!/4)");
    setEpubOpenLocation(engine, { cfi: "epubcfi(/6/4!/4)" });
    setEpubOpenLocation(engine, null);
    expect(withEpubOpenLocation(engine, load({ type: "epub" }))).toBe(load({ type: "epub" }));
  });
});
