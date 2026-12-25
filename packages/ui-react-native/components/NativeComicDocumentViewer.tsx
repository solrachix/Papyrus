import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import {
  PapyrusComicDocumentView,
  type PapyrusComicDocumentViewProps,
} from "@papyrus-sdk/engine-native";
import { useViewerStore } from "@papyrus-sdk/core";
import { DocumentEngine } from "@papyrus-sdk/types";
import { getStrings } from "../mobileStrings";
import {
  ComicBalloonOverlay,
  type ComicBalloon,
  type ComicBalloonSource,
  type ComicBalloonTranslation,
} from "./ComicBalloonOverlay";

type ComicEngineAccess = DocumentEngine & {
  getNativeComicEngineId?: () => string | null;
  getNativeComicDocumentGeneration?: () => number;
  getPageCount: () => number;
};

export default function NativeComicDocumentViewer({
  engine,
  onPageTap,
  balloonZoom = false,
  onTranslateBalloon,
  translation = null,
  onQuoteBalloon,
  onNoteBalloon,
  onBalloonChange,
}: {
  engine: DocumentEngine;
  onPageTap?: () => void;
  /** A tap on a speech balloon enlarges it. Other taps still call `onPageTap`. */
  balloonZoom?: boolean;
  /** Shows "Translate" under the enlarged balloon; the host reads and translates it. */
  onTranslateBalloon?: (balloon: ComicBalloonSource) => void;
  /** What the host has for the open balloon. */
  translation?: ComicBalloonTranslation | null;
  onQuoteBalloon?: (balloon: ComicBalloonSource) => void | Promise<void>;
  onNoteBalloon?: (balloon: ComicBalloonSource) => void | Promise<void>;
  onBalloonChange?: (balloon: ComicBalloonSource | null) => void;
}) {
  const [balloon, setBalloon] = useState<ComicBalloon | null>(null);
  const [container, setContainer] = useState({ width: 0, height: 0 });
  const closeBalloon = useCallback(() => setBalloon(null), []);
  // Once the reader asks for a translation, the next balloons open translated,
  // until one is left in the original.
  const [translated, setTranslated] = useState(false);
  const onBalloonChangeRef = useRef(onBalloonChange);
  onBalloonChangeRef.current = onBalloonChange;
  const openUri = balloon?.uri;
  const openPage = balloon?.page;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (openUri === undefined && !wasOpen.current) return;
    wasOpen.current = openUri !== undefined;
    onBalloonChangeRef.current?.(openUri === undefined ? null : { uri: openUri, page: openPage! });
  }, [openPage, openUri]);
  const nativeEngine = engine as ComicEngineAccess;
  const engineId = nativeEngine.getNativeComicEngineId?.() ?? undefined;
  const documentGeneration = nativeEngine.getNativeComicDocumentGeneration?.() ?? 0;
  const pageCount = nativeEngine.getPageCount();
  const currentPage = useViewerStore((state) => state.currentPage);
  const zoom = useViewerStore((state) => state.zoom);
  const pageTheme = useViewerStore((state) => state.pageTheme);
  const locale = useViewerStore((state) => state.locale);
  const layoutMode = useViewerStore((state) => state.comicLayoutMode);
  const fitMode = useViewerStore((state) => state.comicFitMode);
  const readingDirection = useViewerStore((state) => state.comicReadingDirection);
  const setDocumentState = useViewerStore((state) => state.setDocumentState);
  const t = getStrings(locale);

  // The enlarged balloon belongs to what is on screen.
  useEffect(() => {
    setBalloon(null);
  }, [balloonZoom, container.height, container.width, currentPage, documentGeneration, engineId, layoutMode, zoom]);

  useEffect(() => setTranslated(false), [documentGeneration, engineId]);
  // Several pages may fail together: one alert for the document says it.
  const failedDocument = useRef<string | null>(null);

  useEffect(() => {
    if (!engineId || pageCount <= 0) return;
    setDocumentState({
      pageCount,
      currentPage: Math.min(pageCount, Math.max(1, currentPage)),
      isLoaded: true,
    });
  }, [currentPage, engineId, pageCount, setDocumentState]);

  const viewProps = useMemo(
    () => ({
      engineId,
      documentGeneration,
      pageCount,
      currentPage,
      layoutMode,
      fitMode,
      readingDirection,
      zoom,
      pageTheme,
      onPageChanged: (event: Parameters<NonNullable<PapyrusComicDocumentViewProps["onPageChanged"]>>[0]) => {
        const page = Math.max(1, Math.min(pageCount, event.nativeEvent.page));
        nativeEngine.goToPage(page);
        setDocumentState({ currentPage: page });
      },
      onPageTap: () => onPageTap?.(),
      balloonZoom,
      onBalloonTap: (event: Parameters<NonNullable<PapyrusComicDocumentViewProps["onBalloonTap"]>>[0]) => {
        const { page, uri, x, y, width, height, shaped } = event.nativeEvent;
        setBalloon({ page, uri, x, y, width, height, shaped });
      },
      onZoomChanged: (event: Parameters<NonNullable<PapyrusComicDocumentViewProps["onZoomChanged"]>>[0]) => {
        const nextZoom = Math.max(1, Math.min(5, event.nativeEvent.zoom));
        nativeEngine.setZoom(nextZoom);
        setDocumentState({ zoom: nextZoom });
      },
      onError: (event: Parameters<NonNullable<PapyrusComicDocumentViewProps["onError"]>>[0]) => {
        const failed = `${engineId}:${documentGeneration}`;
        if (failedDocument.current === failed) return;
        failedDocument.current = failed;
        Alert.alert(t.comicPageError, event.nativeEvent.message || t.comicPageError);
      },
    }) satisfies PapyrusComicDocumentViewProps,
    [
      balloonZoom,
      currentPage,
      documentGeneration,
      engineId,
      fitMode,
      layoutMode,
      nativeEngine,
      onPageTap,
      pageCount,
      pageTheme,
      readingDirection,
      setDocumentState,
      t.comicPageError,
      zoom,
    ],
  );

  return (
    <View
      style={styles.container}
      onLayout={({ nativeEvent: { layout } }) =>
        setContainer((current) =>
          current.width === layout.width && current.height === layout.height
            ? current
            : { width: layout.width, height: layout.height }
        )
      }
    >
      <PapyrusComicDocumentView {...viewProps} style={StyleSheet.absoluteFill} />
      {balloon ? (
        <ComicBalloonOverlay
          balloon={balloon}
          container={container}
          closeLabel={t.close}
          strings={t}
          translated={translated}
          onTranslatedChange={setTranslated}
          translation={translation}
          onClose={closeBalloon}
          onTranslate={onTranslateBalloon}
          onQuote={onQuoteBalloon}
          onNote={onNoteBalloon}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1 } });
