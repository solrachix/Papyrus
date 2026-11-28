import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {describe, expect, it} from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, path), "utf8");

describe("PDF highlights never cover the text they mark", () => {
  it("caps the Android highlight fill, whatever opacity the mark was saved with", () => {
    const view = read("android/src/main/java/com/papyrus/engine/PapyrusPdfViewerView.java");
    expect(view).toContain("static final float HIGHLIGHT_MAX_OPACITY = 0.4f;");
    const branch = view.slice(view.indexOf('} else if ("highlight".equals(annotation.markupStyle)) {'));
    expect(branch.slice(0, 600)).toContain("Math.min(annotation.opacity, HIGHLIGHT_MAX_OPACITY)");
  });

  it("caps the iOS PDFKit highlight colour the same way", () => {
    const view = read("ios/PapyrusPdfDocumentView.m");
    expect(view).toContain('if ([type isEqualToString:@"highlight"]) opacity = MIN(opacity, 0.4);');
  });
});
