# Changelog

## Unreleased

## 2026-12-30

### Added

- EPUB continuous scroll (`chapter-scroll`): the whole book scrolls as one, with no button or jump between chapters. Only the chapters near the reader stay open, and the reading place holds while they come and go.
- EPUB: a place can be `href#papyrus-progress=0.42` (a chapter and how far into it), and highlights saved by a Readium reader are drawn from their quoted text.
- `epubLocation` in the document source opens an EPUB at a saved CFI, without showing the start of the book first.
- "Translate" in the text selection menus of EPUB and native PDF (Android and iOS). It only shows when the host passes `onTranslateSelection` to `Viewer`; `getReaderSelectionActionOptions(locale, { translate: true })` offers the same action to other EPUB renderers. The host does the translation.
- `getEpubVisibleParagraphs()` on the mobile engine: the whole paragraphs that touch the EPUB page on screen, in reading order, in both page and scroll modes.
- Comics (Android and iOS): with `comicBalloonZoom`, a tap on a speech balloon enlarges it over the dimmed page, and `onTranslateComicBalloon` adds "Translate" under it. Off by default; `isComicBalloonZoomSupported()` tells whether the installed native code has it. The balloon is found on the device by one C++ finder shared by both platforms, and taps outside balloons still reach `onPageTap`.

### Fixed

- EPUB on WebKit (iOS): touches and text selection work inside the chapters; scripts that come with the book stay blocked.
- EPUB: a quick flick over a page still scrolling no longer counts as a tap.
- Android: in continuous scroll, asking a PDF for the next or previous page (`currentPage`) always takes it there. The viewer ignored the request whenever that page was already partly on screen, so the page number advanced and the page stayed put. It now ignores only the echo of a page it has just reported itself, so finger scrolling is still not pulled back.
- Android: switching a PDF between continuous scroll and page by page with the document open lays the pages out again and stays on the same page. Before, page by page still showed pieces of the neighbouring pages until the document was reopened, and going back to continuous scroll kept one page per screen.
- Android: changing the PDF zoom from the host (`zoom`), such as the reading settings, keeps the point at the centre of the screen, as pinching does. Before, the scroll offset stayed the same while the pages grew, so page 10 could become page 6 with the counter still at 10.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/types` | `0.2.19` |
| `@papyrus-sdk/core` | `0.2.27` (no code change; follows `types`) |
| `@papyrus-sdk/engine-native` | `0.2.31` |
| `@papyrus-sdk/ui-react-native` | `0.2.52` (peers on the three above) |

## 2026-12-17

### Fixed

- EPUB (paged, LTR): turning pages no longer drifts sideways. epub.js turned with `container.scrollLeft += delta` and the WebView snaps each scroll offset to a device pixel (393.09 instead of 393 at dpr 2.75), so the error added up page after page: slivers of the previous/next column showed at the edges, a long-press there selected across pages, and the last page of a chapter could be skipped. Turns now land on an absolute page index.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/ui-react-native` | `0.2.51` (peer on `engine-native` 0.2.30) |

## 2026-11-30

### Fixed

- Android: a minified (R8) host app no longer closes when it opens a PDF. `libjniPdfium.so` creates `com.shockwave.pdfium.util.Size` and `PdfPasswordException` through JNI; R8 removed their constructors because nothing in Java calls them, so laying the document out aborted with "mid == null in call to NewObjectV". `consumer-rules.pro` now keeps both classes. Affects every release since 0.2.27 (when the viewer started measuring pages with `getPageSize`); debug builds were never minified.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/engine-native` | `0.2.30` |
| `@papyrus-sdk/ui-react-native` | `0.2.50` (peer on `engine-native` 0.2.30) |

## 2026-11-29

### Fixed

- Text documents (TXT) that are not UTF-8 and have no BOM open instead of failing to decode (a blank reader in the host). The platform detector picks the encoding (ICU `CharsetDetector` on Android API 24+, `NSString stringEncodingForData` on iOS) among GB18030, Big5, Shift_JIS, EUC-JP, EUC-KR, Windows-1252 and ISO-8859-1, without lossy conversion. Latin encodings are refused when the bytes look like double-byte CJK, and GB18030 is the last resort.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/engine-native` | `0.2.29` |
| `@papyrus-sdk/ui-react-native` | `0.2.49` (peer on `engine-native` 0.2.29) |

## 2026-11-28

### Fixed

- iOS PDF: the reader's actions (Define, Highlight with its colours and text marks, Note) are part of PDFKit's own selection menu (a `PDFView` subclass building the menu), so selecting text shows the passage and the menu at once. "Select All", which hung long documents, is no longer offered.
- iOS PDF: tapping a mark no longer presents a native edit menu when the host handles the tap, so the host's sheet opens.
- PDF (iOS and Android): a highlight fill never covers the text it marks (capped at 0.4 opacity, whatever opacity it was saved with).
- EPUB: building a selection's context no longer copies the whole chapter on every selection change, and the report to the host is coalesced; long chapters stopped freezing the selection.

### Added

- iOS PDF: `annotationHighlightColors` / `annotationHighlightColorLabels` on the native PDF view; `ui-react-native` passes the five annotation colours.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/engine-native` | `0.2.28` |
| `@papyrus-sdk/ui-react-native` | `0.2.48` (peer on `engine-native` 0.2.28) |

## 2026-11-27

### Fixed

- Android PDF: the engine no longer opens every page to lay a document out, and keeps at most six pdfium pages open. A 1,404-page book went from 813 MB to 194 MB of native heap while reading, and from 830 MB to 209 MB after leaving the reader.
- Android PDF: a long reading session reopens the document when pdfium's internal cache has grown (96 MB or 400 pages), keeping memory bounded on large and scanned documents.
- Android PDF: closing a document or a page is accounted honestly; failures show in `getLifecycleStats()` (`retainedPdfPages`, `failedDocumentCloses`, `leakedPdfPages`) instead of being reported as released.
- Android: consumer R8 rules keep the pdfium members the engine reaches by reflection.

### Added

- `engine.suspend()` / `engine.resume()` release and reopen the native PDF document while the reader is not on screen.
- `generateThumbnail()` and `isThumbnailGenerationSupported()`: one PDF page or the EPUB cover as an image file, without an engine or a view (Android; iOS reports unsupported).
- `getLifecycleStats()` adds `openPdfPages`, `canClosePdfPages`, `suspendedDocuments` and `documentRecycles`.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/engine-native` | `0.2.27` |
| `@papyrus-sdk/ui-react-native` | `0.2.47` (peer on `engine-native` 0.2.27; no code change since 0.2.46) |

## 2026-10-12

### Fixed

- EPUB freehand ink now previews against the iframe viewport while the pointer is moving, including paginated layouts whose body is wider or offset from the visible page.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/ui-react-native` | `0.2.37` |

## 2026-09-16

### Changed

- O duplo toque seleciona a palavra inteira sob o dedo (acentos e hífen inclusos) e mostra a barra de ações imediatamente, no Android e no iOS.
- Tocar fora da seleção apenas desseleciona: não abre mais a folha Páginas nem alterna o chrome do leitor.
- Arrastar as alças estende a seleção respeitando os limites de cada linha; arrastar fora limpa a seleção e rola normalmente.
- O scroll com seleção ativa voltou a funcionar e a extração de texto do PDFium passou a ser coalescida (último pedido vence), removendo o travamento ao arrastar.
- A barra de ações da seleção usa os ícones Lucide (`PencilLine`, `Copy`, `Underline`, `MessageSquareQuote`) e a aba de notas apresenta o conteúdo com aspas decorativas.
- O tool dock respeita o safe area e a altura da barra inferior ao posicionar os controles.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/types` | `0.2.15` |
| `@papyrus-sdk/core` | `0.2.22` |
| `@papyrus-sdk/engine-native` | `0.2.21` |
| `@papyrus-sdk/ui-react-native` | `0.2.32` |

## 2026-09-11

### Changed

- O trilho do scrubber agora aparece apenas durante o arraste, revelando com animação a partir do pill.
- O trilho termina mais próximo da barra inferior em telas altas, sem colidir com os controles.
- O arraste do scrubber permanece funcional quando a medição de janela retorna coordenadas inválidas (fallback pelo delta do gesto).

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/ui-react-native` | `0.2.31` |

## 2026-09-10

### Changed

- Corrigido o arraste de scroll do leitor PDF Android após interações de seleção.
- Seleção de texto agora é ativada por duplo toque e não expande artificialmente para a linha inteira.
- O toque fora da seleção retorna ao fluxo normal de scroll.
- O contador de páginas do leitor mobile agora fica à direita e funciona como um controle de navegação vertical.
- Pré-visualizações nativas no seletor de páginas permanecem visíveis durante a virtualização da lista.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/engine-native` | `0.2.20` |
| `@papyrus-sdk/ui-react-native` | `0.2.27` |

## 2026-09-03

### Changed

This release packages the Android reader stabilization cycle from PR20 through
PR29.

- Improved EPUB, TXT, PDF and comic document loading lifecycle handling.
- Stabilized PDF pinch rendering, distant jumps, rotation recovery and large
  document virtualization on Android.
- Added render, scroll, native surface and memory/lifecycle diagnostics that
  remain opt-in.
- Added Android memory/lifecycle stress validation with bounded view and bitmap
  ownership behavior.
- Made the Expo 52 / pnpm isolated Android release build reproducible.
- Preserved the existing public package APIs; this is a patch release.

### Published packages

| Package | Version |
| --- | --- |
| `@papyrus-sdk/core` | `0.2.21` |
| `@papyrus-sdk/engine-cbr` | `0.1.2` |
| `@papyrus-sdk/engine-cbz` | `0.1.2` |
| `@papyrus-sdk/engine-cbz-rust` | `0.1.1` |
| `@papyrus-sdk/engine-native` | `0.2.19` |
| `@papyrus-sdk/engine-pdfjs` | `0.2.11` |
| `@papyrus-sdk/types` | `0.2.14` |
| `@papyrus-sdk/ui-react` | `0.2.30` |
| `@papyrus-sdk/ui-react-native` | `0.2.26` |

`@papyrus-sdk/core@0.2.20` was superseded by `0.2.21` to align its published
types dependency with this release. Publish `@papyrus-sdk/types` before core.
