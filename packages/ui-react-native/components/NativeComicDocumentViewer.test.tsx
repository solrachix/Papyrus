import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ props: {} as any, back: null as null | (() => boolean) }));
vi.mock("react-native", async () => {
  const React = await import("react");
  const View = ({ children, onLayout, testID }: any) => {
    React.useEffect(() => { onLayout?.({ nativeEvent: { layout: { width: 400, height: 800 } } }); }, []);
    return React.createElement("div", { "data-testid": testID }, children);
  };
  class Value { setValue() {} interpolate() { return 0; } }
  return {
    View,
    Text: ({ children }: any) => React.createElement("span", null, children),
    Pressable: ({ children, onPress, accessibilityLabel }: any) => React.createElement("button", { onClick: onPress, "aria-label": accessibilityLabel }, children),
    StyleSheet: { create: (s: any) => s, absoluteFill: {} },
    Alert: { alert: vi.fn() },
    Easing: { out: (f: any) => f, cubic: (n: number) => n },
    BackHandler: { addEventListener: (_: string, handler: () => boolean) => { native.back = handler; return { remove: () => { native.back = null; } }; } },
    Animated: { View, Image: ({ source }: any) => React.createElement("img", { src: source.uri, alt: "" }), Value, timing: () => ({ start: () => undefined }) },
  };
});
vi.mock("../icons", () => ({ IconTranslate: () => null }));
vi.mock("@papyrus-sdk/engine-native", () => ({ PapyrusComicDocumentView: (props: any) => { native.props = props; return null; } }));

import { useViewerStore } from "@papyrus-sdk/core";
import NativeComicDocumentViewer from "./NativeComicDocumentViewer";

const engine = {
  getNativeComicEngineId: () => "comic", getNativeComicDocumentGeneration: () => 1, getPageCount: () => 5,
  goToPage: vi.fn(), setZoom: vi.fn(),
} as any;
const tapBalloon = () => act(() => native.props.onBalloonTap({ nativeEvent: {
  page: 2, uri: "file:///balloon.jpg", pictureWidth: 300, pictureHeight: 150, x: 100, y: 200, width: 90, height: 45 } }));

beforeEach(() => useViewerStore.getState().setDocumentState({ currentPage: 2, zoom: 1, locale: "pt-BR" }));
afterEach(cleanup);

describe("comic balloon in the native viewer", () => {
  it("stays off unless the host turns it on", () => {
    render(<NativeComicDocumentViewer engine={engine} />);
    expect(native.props.balloonZoom).toBe(false);
  });
  it("opens the balloon, and any tap or the back button closes it", () => {
    const onPageTap = vi.fn();
    render(<NativeComicDocumentViewer engine={engine} balloonZoom onPageTap={onPageTap} />);
    expect(native.props.balloonZoom).toBe(true);
    tapBalloon();
    expect(screen.getByTestId("papyrus-comic-balloon")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Traduzir" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByTestId("papyrus-comic-balloon")).toBeNull();
    tapBalloon();
    act(() => { expect(native.back?.()).toBe(true); });
    expect(screen.queryByTestId("papyrus-comic-balloon")).toBeNull();
    expect(onPageTap).not.toHaveBeenCalled();
    act(() => native.props.onPageTap());
    expect(onPageTap).toHaveBeenCalledTimes(1);
  });
  it("hands the picture to the host and closes when the page turns", () => {
    const onTranslateBalloon = vi.fn();
    render(<NativeComicDocumentViewer engine={engine} balloonZoom onTranslateBalloon={onTranslateBalloon} />);
    tapBalloon();
    fireEvent.click(screen.getByRole("button", { name: "Traduzir" }));
    expect(onTranslateBalloon).toHaveBeenCalledWith({ uri: "file:///balloon.jpg", page: 2 });
    act(() => useViewerStore.getState().setDocumentState({ currentPage: 3 }));
    expect(screen.queryByTestId("papyrus-comic-balloon")).toBeNull();
  });
});
