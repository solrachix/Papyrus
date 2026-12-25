import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ props: {} as any, back: null as null | (() => boolean), blank: vi.fn() }));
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
    ActivityIndicator: () => null,
    Pressable: ({ children, onPress, accessibilityLabel, testID, disabled }: any) => React.createElement("button", { onClick: onPress, disabled, "aria-label": accessibilityLabel, "data-testid": testID }, children),
    StyleSheet: { create: (s: any) => s, absoluteFill: {} },
    Alert: { alert: vi.fn() },
    Easing: { out: (f: any) => f, cubic: (n: number) => n },
    BackHandler: { addEventListener: (_: string, handler: () => boolean) => { native.back = handler; return { remove: () => { native.back = null; } }; } },
    Animated: { View, Image: ({ source }: any) => React.createElement("img", { src: source.uri, alt: "" }), Value, timing: () => ({ start: () => undefined }) },
  };
});
vi.mock("../icons", () => ({ IconTranslate: () => null, IconQuote: () => null, IconPencilLine: () => null }));
vi.mock("@papyrus-sdk/engine-native", () => ({ blankComicBalloon: native.blank, PapyrusComicDocumentView: (props: any) => { native.props = props; return null; } }));

import { Alert } from "react-native";
import { useViewerStore } from "@papyrus-sdk/core";
import NativeComicDocumentViewer from "./NativeComicDocumentViewer";

const engine = {
  getNativeComicEngineId: () => "comic", getNativeComicDocumentGeneration: () => 1, getPageCount: () => 5,
  goToPage: vi.fn(), setZoom: vi.fn(),
} as any;
let now = 1000;
const tapBalloon = (uri = "file:///balloon.jpg") => {
  act(() => native.props.onBalloonTap({ nativeEvent: {
    page: 2, uri, pictureWidth: 300, pictureHeight: 150, x: 100, y: 200, width: 90, height: 45 } }));
  now += 1000;
};
const blankPicture = { uri: "file:///blank.webp", paper: "#ffffff", rows: Array.from({ length: 48 }, () => [0.05, 0.95]).flat() };

beforeEach(() => {
  vi.spyOn(Date, "now").mockImplementation(() => now);
  native.blank.mockReset().mockResolvedValue(blankPicture);
  useViewerStore.getState().setDocumentState({ currentPage: 2, zoom: 1, locale: "pt-BR" });
});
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
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]!);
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
  it("writes the translation in the balloon and opens the next one translated", async () => {
    const onTranslateBalloon = vi.fn();
    const view = (translation: any) => (
      <NativeComicDocumentViewer engine={engine} balloonZoom onTranslateBalloon={onTranslateBalloon} translation={translation} />
    );
    const { rerender } = render(view(null));
    tapBalloon();
    expect(onTranslateBalloon).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Traduzir" }));
    rerender(view({ uri: "file:///balloon.jpg", status: "loading", downloading: true, progress: 0.42 }));
    expect(screen.getByRole("button", { name: "Baixando o idioma 42%" })).toBeTruthy();
    rerender(view({ uri: "file:///balloon.jpg", status: "done", text: "Olá, Cenoura!" }));
    expect((await screen.findByTestId("papyrus-comic-balloon-translated")).textContent).toContain("Olá, Cenoura!");
    // A tap on the balloon goes back to the original, and another one returns.
    fireEvent.click(screen.getByTestId("papyrus-comic-balloon-picture"));
    expect(screen.queryByTestId("papyrus-comic-balloon-translated")).toBeNull();
    fireEvent.click(screen.getByTestId("papyrus-comic-balloon-picture"));
    expect(screen.getByTestId("papyrus-comic-balloon-translated")).toBeTruthy();
    expect(onTranslateBalloon).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    tapBalloon("file:///other.jpg");
    expect(onTranslateBalloon).toHaveBeenLastCalledWith({ uri: "file:///other.jpg", page: 2 });
  });
  it("shows the words below when the letters cannot be erased", async () => {
    native.blank.mockResolvedValue(null);
    render(<NativeComicDocumentViewer engine={engine} balloonZoom onTranslateBalloon={vi.fn()}
      translation={{ uri: "file:///balloon.jpg", status: "done", text: "Olá!" }} />);
    tapBalloon();
    fireEvent.click(screen.getByRole("button", { name: "Traduzir" }));
    expect(await screen.findByText("Olá!")).toBeTruthy();
    expect(screen.queryByTestId("papyrus-comic-balloon-translated")).toBeNull();
  });
  it("tries a failed translation again", () => {
    const onTranslateBalloon = vi.fn();
    render(<NativeComicDocumentViewer engine={engine} balloonZoom onTranslateBalloon={onTranslateBalloon}
      translation={{ uri: "file:///balloon.jpg", status: "message", message: "Sem conexão", retry: true }} />);
    tapBalloon();
    fireEvent.click(screen.getByRole("button", { name: "Traduzir" }));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onTranslateBalloon).toHaveBeenCalledTimes(2);
  });
  it("quotes and notes the balloon, and tells the host when it opens and closes", () => {
    const onQuote = vi.fn(), onNote = vi.fn(), onChange = vi.fn();
    render(<NativeComicDocumentViewer engine={engine} balloonZoom onQuoteBalloon={onQuote} onNoteBalloon={onNote} onBalloonChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
    tapBalloon();
    expect(onChange).toHaveBeenLastCalledWith({ uri: "file:///balloon.jpg", page: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Citar" }));
    fireEvent.click(screen.getByRole("button", { name: "Anotar" }));
    expect(onQuote).toHaveBeenCalledWith({ uri: "file:///balloon.jpg", page: 2 });
    expect(onNote).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]!);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
  it("says once that pages of the document cannot be shown", () => {
    vi.mocked(Alert.alert).mockClear();
    render(<NativeComicDocumentViewer engine={engine} />);
    act(() => { for (let i = 0; i < 3; i += 1) native.props.onError({ nativeEvent: { message: "Comic page is unavailable" } }); });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });
});
