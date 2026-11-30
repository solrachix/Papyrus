export type ViewMode = "single" | "double" | "continuous";
export type UITheme = "light" | "dark";
export type PageTheme = "normal" | "sepia" | "dark" | "high-contrast";
export type Locale = "en" | "pt-BR";
export type RenderTargetType =
  | "canvas"
  | "element"
  | "webview"
  | "native-text"
  | "native-comic";
export type PdfViewerMode = "native" | "compat";
export type PdfScrollDirection = "vertical" | "horizontal";
export type PdfPageMode = "single" | "continuous";

export interface PdfVisiblePage {
  pageIndex: number;
  visibleRatio: number;
}

export interface PdfViewportState {
  zoom: number;
  currentPage: number;
  visiblePages: PdfVisiblePage[];
  isGestureActive: boolean;
}

export interface PdfViewportCommandHandle {
  goToPage(page: number): void;
  setZoom(zoom: number): void;
  fitToWidth(): void;
  resetZoom(): void;
}

export interface FileLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type DocumentSource =
  | ArrayBuffer
  | Uint8Array
  | string
  | { uri: string }
  | { data: ArrayBuffer | Uint8Array }
  | FileLike;

export type EpubReadingMode = "paged" | "chapter-scroll";
/** "original" keeps the publisher CSS for that property. */
/** Built-in families, or "custom:<id>" for a font the host registered. */
export type EpubFontFamily = "original" | "serif" | "sans" | "mono" | `custom:${string}`;
/** A font the host app ships, sent to the EPUB runtime as a data URL. */
export interface EpubCustomFont {
  /** Lowercase id; typography refers to it as "custom:<id>". */
  id: string;
  /** CSS family name used inside the book. */
  family: string;
  /** data:font/ttf;base64,… (or woff/woff2). */
  src: string;
}
export type EpubPageMargin = "original" | "narrow" | "medium" | "wide";
export type EpubTextAlign = "original" | "justify" | "left";
export interface EpubTypography {
  fontFamily: EpubFontFamily;
  /** Unitless line height (1.2–2.0), or null for the publisher value. */
  lineHeight: number | null;
  margin: EpubPageMargin;
  textAlign: EpubTextAlign;
}
export interface EpubReadingLocation {
  version: 1;
  cfi: string;
  href: string;
  chapter: number;
  chapterCount: number;
  visualPage: number | null;
  visualPageCount: number | null;
  progress: number;
  mode: EpubReadingMode;
  atStart: boolean;
  atEnd: boolean;
}

export type DocumentType = "pdf" | "epub" | "text" | "comic";
export type ComicFormat = "cbz" | "cbr";
export type ComicLayoutMode = "single" | "continuous";
export type ComicFitMode = "width" | "page";
export type ComicReadingDirection = "ltr" | "rtl";

export interface TextLocation {
  offset: number;
}

export interface TextRange {
  start: number;
  end: number;
}

export interface TextSearchResult {
  kind: "text";
  location: { kind: "textRange" } & TextRange;
  text: string;
  matchIndex: number;
}

export type ReadingMode =
  | "focus"
  | "controlsVisible"
  | "readingDimmed"
  | "modalSurfaceOpen"
  | "annotate";

export type ActiveSurface =
  | "none"
  | "search"
  | "jump"
  | "outline"
  | "thumbnails"
  | "comments"
  | "info"
  | "documentActions"
  | "theme";

export type MobilePrimaryDestination =
  | "none"
  | "pages"
  | "contents"
  | "progress"
  | "search"
  | "notes"
  | "display"
  | "info"
  | "documentActions"
  | "annotate";

export interface MobileShellState {
  activeMobileDestination: MobilePrimaryDestination;
  mobileKeyboardOpen: boolean;
  mobileDockVisible: boolean;
  mobileProgressPillVisible: boolean;
}

export interface DocumentLocation {
  kind: "page" | "section" | "progress" | "range";
  label: string;
  primaryValue: number | string;
  secondaryValue?: number | string;
  engineTarget?: unknown;
}

export type NavigationTarget = DocumentLocation;

export interface ReaderCapabilities {
  "search.text"?: boolean;
  "navigation.page"?: boolean;
  "navigation.section"?: boolean;
  "documentActions.share"?: boolean;
  "documentActions.export"?: boolean;
}

export interface CapabilityState {
  status: "unknown" | "ready" | "partial";
  values: ReaderCapabilities;
  errors: string[];
}

export interface DocumentLoadRequest {
  type: DocumentType;
  source: DocumentSource;
  format?: ComicFormat;
  /**
   * EPUB only: where the book opens. The first page shown is this CFI, in
   * this reading mode, instead of the book's start followed by a jump. An
   * unknown or broken CFI opens the book at its start.
   */
  epubLocation?: { cfi: string; mode?: EpubReadingMode } | null;
}

export type DocumentLoadInput = DocumentSource | DocumentLoadRequest;

export interface TextItem {
  str: string;
  dir: string;
  width: number;
  height: number;
  transform: number[];
  fontName: string;
}

export interface SearchResult {
  pageIndex: number;
  text: string;
  matchIndex: number;
  rects?: { x: number; y: number; width: number; height: number }[];
}

/** Search result union; page-based SearchResult remains unchanged for PDF. */
export type ReaderSearchResult = SearchResult | TextSearchResult;

export interface TextRangeSelection extends TextRange {
  text: string;
}

export interface TextSelection {
  text: string;
  rects: { x: number; y: number; width: number; height: number }[];
}

export interface TextSelectionPoint {
  /** Normalized page coordinate, with origin at the top-left. */
  x: number;
  y: number;
}

export interface TextSelectionEndpoints {
  start: TextSelectionPoint;
  end: TextSelectionPoint;
}

export interface RenderPageTelemetryContext {
  enabled?: boolean;
  renderRequestId?: string;
  surfaceId?: string;
  pageIndex?: number;
  generation?: number;
  runId?: string;
  sampleId?: string;
  documentLoadId?: string;
  fixture?: string;
}

export interface AnnotationReply {
  id: string;
  annotationId: string;
  content: string;
  createdAt: number;
}

export type AnnotationMarkupStyle = "highlight" | "underline" | "strikeout" | "squiggly" | "none";
export interface AnnotationAnchorContext {
  version: 1;
  /** Stable file/edition identity, never a native engine ID or WebView session. */
  documentId?: string;
  documentVersion?: string;
  quote: string;
  prefix?: string;
  suffix?: string;
}
/** Reflow-aware EPUB ink anchors stored alongside legacy static ink geometry. */
export interface EpubInkPoint {
  cfiRange: string;
  quote: string;
  /** Offset from the glyph origin, in line-height units. */
  x: number;
  y: number;
}
export interface EpubInkSegment {
  href: string;
  spineIndex?: number;
  points: EpubInkPoint[];
}
export type EpubInkPreset = "ink" | "highlight" | "underline";
export interface EpubInkData {
  version: 1;
  kind: "epub-ink";
  documentId?: string;
  /** Drawing tool used to create the stroke. Optional for older annotations. */
  preset?: EpubInkPreset;
  segments: EpubInkSegment[];
}
export type AnnotationAnchor = AnnotationAnchorContext & (
  | {kind: "pdf-geometry"; pageIndex: number; rects: {x: number; y: number; width: number; height: number}[]}
  | {kind: "epub-cfi"; cfiRange: string; href: string; spineIndex?: number}
  | {kind: "text-range"; start: number; end: number; encoding: "utf-16"}
);
export interface AnchoredTextSelection {
  text: string;
  pageIndex: number;
  anchor: AnnotationAnchor;
}

export interface Annotation {
  id: string;
  anchor?: AnnotationAnchor;
  /** Optional sidecar; older readers continue to use anchor/rect/path. */
  epubInk?: EpubInkData;
  markupStyle?: AnnotationMarkupStyle;
  /** Note body is independent from the selected quote; absent means legacy. */
  noteContent?: string;
  type:
    | "highlight"
    | "underline"
    | "squiggly"
    | "strikeout"
    | "text"
    | "comment"
    | "ink";
  pageIndex: number;
  content?: string;
  rect: { x: number; y: number; width: number; height: number };
  rects?: { x: number; y: number; width: number; height: number }[];
  /** Stable UTF-16 range for text documents; never a screen coordinate. */
  textRange?: TextRange;
  path?: { x: number; y: number }[];
  color: string;
  opacity?: number;
  strokeWidth?: number;
  createdAt: number;
  updatedAt?: number;
  replies?: AnnotationReply[];
}

/** Transient, normalized ink stroke batch emitted when a native drawing gesture ends. */
export interface InkStrokeCommit {
  path: { x: number; y: number }[];
  color: string;
  opacity: number;
  strokeWidth: number;
}

export interface OutlineItem {
  title: string;
  pageIndex: number;
  dest?: PageDestination;
  children?: OutlineItem[];
}

export type PageDestination =
  | string
  | { kind: "pageIndex"; value: number }
  | { kind: "pageNumber"; value: number }
  | { kind: "named"; value: string }
  | { kind: "href"; value: string };

export interface PapyrusConfig {
  initialPage?: number;
  initialZoom?: number;
  initialRotation?: number;
  initialViewMode?: ViewMode;
  initialEpubReadingMode?: EpubReadingMode;
  /** Reader typography overrides for EPUB. Defaults keep the publisher CSS. */
  initialEpubTypography?: Partial<EpubTypography>;
  viewerMode?: PdfViewerMode;
  initialUITheme?: UITheme;
  initialPageTheme?: PageTheme;
  initialAccentColor?: string;
  initialLocale?: Locale;
  initialAnnotations?: Annotation[];
  initialTextOffset?: number;
  initialComicLayoutMode?: ComicLayoutMode;
  initialComicFitMode?: ComicFitMode;
  initialComicReadingDirection?: ComicReadingDirection;
  sidebarLeftOpen?: boolean;
  sidebarRightOpen?: boolean;
}

export enum PapyrusEventType {
  DOCUMENT_LOADED = "DOCUMENT_LOADED",
  PAGE_CHANGED = "PAGE_CHANGED",
  ZOOM_CHANGED = "ZOOM_CHANGED",
  ANNOTATION_CREATED = "ANNOTATION_CREATED",
  ANNOTATION_UPDATED = "ANNOTATION_UPDATED",
  ANNOTATION_DELETED = "ANNOTATION_DELETED",
  ANNOTATION_REPLY_ADDED = "ANNOTATION_REPLY_ADDED",
  SEARCH_TRIGGERED = "SEARCH_TRIGGERED",
  TEXT_SELECTED = "TEXT_SELECTED",
  TEXT_RANGE_SELECTED = "TEXT_RANGE_SELECTED",
}

export interface EventPayloads {
  [PapyrusEventType.DOCUMENT_LOADED]: { pageCount: number };
  [PapyrusEventType.PAGE_CHANGED]: { pageNumber: number };
  [PapyrusEventType.ZOOM_CHANGED]: { zoom: number };
  [PapyrusEventType.ANNOTATION_CREATED]: { annotation: Annotation };
  [PapyrusEventType.ANNOTATION_UPDATED]: { annotation: Annotation };
  [PapyrusEventType.ANNOTATION_DELETED]: { annotationId: string };
  [PapyrusEventType.ANNOTATION_REPLY_ADDED]: {
    annotationId: string;
    reply: AnnotationReply;
    annotation: Annotation;
  };
  [PapyrusEventType.SEARCH_TRIGGERED]: { query: string };
  [PapyrusEventType.TEXT_SELECTED]: { text: string; pageIndex: number };
  [PapyrusEventType.TEXT_RANGE_SELECTED]: TextRangeSelection;
}

export type PapyrusEventListener<T extends PapyrusEventType> = (
  payload: EventPayloads[T]
) => void;

/**
 * Interface agnóstica do Motor.
 * A UI interage apenas com estes métodos.
 */
export interface DocumentEngine {
  load(source: DocumentSource): Promise<void>;
  load(request: DocumentLoadRequest): Promise<void>;
  getPageCount(): number;
  getCurrentPage(): number;
  goToPage(page: number): void;
  setZoom(zoom: number): void;
  getZoom(): number;
  rotate(direction: "clockwise" | "counterclockwise"): void;
  getRotation(): number;

  /**
   * Renderiza o conteúdo visual da página.
   * target: HTMLCanvasElement no Web ou NativeHandle no RN.
   */
  renderPage(
    pageIndex: number,
    target: any,
    scale: number,
    telemetry?: RenderPageTelemetryContext
  ): Promise<void | RenderPageResult>;

  /**
   * Renderiza a camada de texto para seleção.
   * container: HTMLElement no Web ou GhostView no RN.
   */
  renderTextLayer(
    pageIndex: number,
    container: any,
    scale: number
  ): Promise<void>;

  getTextContent(pageIndex: number): Promise<TextItem[]>;
  getPageDimensions(
    pageIndex: number
  ): Promise<{ width: number; height: number }>;
  /** Optional low-resolution preview used by mobile navigation sheets. */
  getPagePreview?(pageIndex: number): Promise<string | null>;
  goToAnnotation?(annotation: Annotation): void | Promise<void>;
  getDocumentIdentity?(): string | undefined;
  searchText?(query: string): Promise<SearchResult[]>;
  /** Text-only location APIs use UTF-16 offsets and do not synthesize pages. */
  getTextLength?(): number;
  getCurrentTextOffset?(): number;
  goToTextOffset?(offset: number): void;
  searchTextRanges?(query: string): Promise<TextSearchResult[]>;
  selectText?(
    pageIndex: number,
    rect: { x: number; y: number; width: number; height: number },
    endpoints?: TextSelectionEndpoints
  ): Promise<TextSelection | null>;
  getOutline(): Promise<OutlineItem[]>;
  getPageIndex(dest: PageDestination): Promise<number | null>;
  getRenderTargetType?(): RenderTargetType;
  getPageLayoutMode?(): "single" | "continuous";
  destroy(): void;
}

export type RenderPageResult = {
  status: "ready" | "stale" | "cancelled";
  requestId?: string;
};
