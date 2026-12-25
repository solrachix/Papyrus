import { describe, expect, it, vi } from "vitest";

import { isNativeViewManagerRegistered, nativeViewHasProp } from "./nativeViewAvailability";

describe("isNativeViewManagerRegistered", () => {
  it("uses React Native's explicit view-manager registry probe", () => {
    const hasViewManagerConfig = vi.fn(() => true);

    expect(
      isNativeViewManagerRegistered(
        { hasViewManagerConfig },
        "PapyrusPdfDocumentView"
      )
    ).toBe(true);
    expect(hasViewManagerConfig).toHaveBeenCalledWith("PapyrusPdfDocumentView");
  });

  it("reports a missing manager and tolerates an unavailable probe", () => {
    expect(
      isNativeViewManagerRegistered({ hasViewManagerConfig: () => false }, "Missing")
    ).toBe(false);
    expect(isNativeViewManagerRegistered({}, "Missing")).toBe(false);
    expect(
      isNativeViewManagerRegistered(
        { hasViewManagerConfig: () => { throw new Error("unavailable"); } },
        "Missing"
      )
    ).toBe(false);
  });
});

describe("nativeViewHasProp", () => {
  it("tells a build that has the prop from an older one", () => {
    const registry = (NativeProps?: Record<string, unknown>) => ({ getViewManagerConfig: () => (NativeProps ? { NativeProps } : null) });
    expect(nativeViewHasProp(registry({ balloonZoom: "boolean" }), "PapyrusComicDocumentView", "balloonZoom")).toBe(true);
    expect(nativeViewHasProp(registry({ zoom: "number" }), "PapyrusComicDocumentView", "balloonZoom")).toBe(false);
    expect(nativeViewHasProp(registry(), "PapyrusComicDocumentView", "balloonZoom")).toBe(false);
    expect(nativeViewHasProp({}, "PapyrusComicDocumentView", "balloonZoom")).toBe(false);
    expect(nativeViewHasProp({ getViewManagerConfig: () => { throw new Error("missing"); } }, "PapyrusComicDocumentView", "balloonZoom")).toBe(false);
  });
});
