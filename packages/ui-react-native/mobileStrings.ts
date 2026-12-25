import { Locale } from "@papyrus-sdk/types";

type Strings = {
  pages: string;
  contents: string;
  progress: string;
  search: string;
  notes: string;
  select: string;
  underline: string;
  squiggly: string;
  strikeout: string;
  ink: string;
  color: string;
  tools: string;
  read: string;
  edit: string;
  done: string;
  page: string;
  summary: string;
  pagesTab: string;
  summaryTab: string;
  searchPlaceholder: string;
  searchGo: string;
  allResults: string;
  results: string;
  searching: string;
  noResults: string;
  noSummary: string;
  noAnnotations: string;
  untitled: string;
  pageTransition: string;
  continuous: string;
  pageByPage: string;
  layout: string;
  singlePage: string;
  doublePage: string;
  rotate: string;
  clockwise: string;
  counterclockwise: string;
  rotationOriginal: string;
  zoom: string;
  highlight: string;
  strike: string;
  text: string;
  note: string;
  editNote: string;
  notePlaceholder: string;
  cancel: string;
  save: string;
  language: string;
  english: string;
  portuguese: string;
  appearance: string;
  light: string;
  dark: string;
  pageTheme: string;
  themeOriginal: string;
  themeSepia: string;
  themeDark: string;
  themeContrast: string;
  info: string;
  more: string;
  close: string;
  copy: string;
  selectAll: string;
  define: string;
  translate: string;
  defineSingleWordHint: string;
  annotate: string;
  annotationHighlight: string;
  annotationUnderline: string;
  annotationStrikeout: string;
  annotationSquiggly: string;
  annotationNote: string;
  annotationColor: string;
  annotationIndicatorOnly: string;
  deleteAnnotationConfirmation: string;
  deleteAnnotation: string;
  previousPage: string;
  nextPage: string;
  comicMode: string;
  comicSingle: string;
  comicContinuous: string;
  comicFit: string;
  comicFitWidth: string;
  comicFitPage: string;
  comicDirection: string;
  comicLtr: string;
  comicRtl: string;
  comicPageError: string;
  comicSeeOriginal: string;
  comicSeeTranslation: string;
  comicTranslating: string;
  comicDownloadingLanguage: string;
  comicDownloadingHint: string;
  comicTryAgain: string;
  comicQuote: string;
  comicNote: string;
  selectionActions: string;
  consult: string;
  colorYellow: string;
  colorPink: string;
  colorBlue: string;
  colorGreen: string;
  colorPurple: string;
  toolPen: string;
  toolMarker: string;
  toolEraser: string;
  freehandHint: string;
  undo: string;
  redo: string;
  strokeWidth: string;
  typographyFont: string;
  typographyOriginal: string;
  typographySerif: string;
  typographySans: string;
  typographyMono: string;
  typographyLineHeight: string;
  typographyMargins: string;
  typographyNarrow: string;
  typographyMedium: string;
  typographyWide: string;
  typographyAlignment: string;
  typographyJustify: string;
  typographyLeft: string;
  chapter: string;
  clearSearch: string;
  previousResult: string;
  nextResult: string;
  showResults: string;
  closeSearch: string;
  searchHint: string;
  display: string;
  fontSize: string;
  decreaseFont: string;
  increaseFont: string;
  chapterScroll: string;
  closeSettings: string;
  closeMore: string;
  documentActions: string;
  closeDocumentActions: string;
  share: string;
  export: string;
  goToPage: string;
  goToChapter: string;
  pageNumber: string;
  chapterNumber: string;
  go: string;
  closeNavigation: string;
  dragToClose: string;
  zoomIn: string;
  zoomOut: string;
};

const STRINGS: Record<Locale, Strings> = {
  en: {
    pages: "Pages",
    contents: "Contents",
    progress: "Progress",
    search: "Search",
    notes: "Notes",
    select: "Select",
    underline: "Underline",
    squiggly: "Squiggly",
    strikeout: "Strikeout",
    ink: "Ink",
    color: "Color",
    tools: "Tools",
    read: "Read",
    edit: "Edit",
    done: "Done",
    page: "Page",
    summary: "Summary",
    pagesTab: "Pages",
    summaryTab: "Summary",
    searchPlaceholder: "Search text...",
    searchGo: "Go",
    allResults: "All results",
    results: "results",
    searching: "Searching...",
    noResults: "No results yet.",
    noSummary: "No summary available.",
    noAnnotations: "No annotations yet.",
    untitled: "Untitled",
    pageTransition: "Page transition",
    continuous: "Continuous",
    pageByPage: "Page by page",
    layout: "Layout",
    singlePage: "Single page",
    doublePage: "Double page",
    rotate: "Rotate",
    clockwise: "Clockwise",
    counterclockwise: "Counterclockwise",
    rotationOriginal: "Original / 0°",
    zoom: "Zoom",
    highlight: "Highlight",
    strike: "Strike",
    text: "Text",
    note: "Note",
    editNote: "Edit note",
    notePlaceholder: "Write your note...",
    cancel: "Cancel",
    save: "Save",
    language: "Language",
    english: "English",
    portuguese: "Portuguese (BR)",
    appearance: "Appearance",
    light: "Light",
    dark: "Dark",
    pageTheme: "Page theme",
    themeOriginal: "Original",
    themeSepia: "Sepia",
    themeDark: "Dark",
    themeContrast: "High contrast",
    info: "Info",
    more: "More",
    close: "Close",
    copy: "Copy",
    selectAll: "Select all",
    define: "Define",
    translate: "Translate",
    defineSingleWordHint: "Select a single word to define.",
    annotate: "Annotate",
    annotationHighlight: "Highlight",
    annotationUnderline: "Underline",
    annotationStrikeout: "Strikeout",
    annotationSquiggly: "Squiggly",
    annotationNote: "Note",
    annotationColor: "Color",
    annotationIndicatorOnly: "Note indicator only",
    deleteAnnotationConfirmation: "Delete this annotation and its note?",
    deleteAnnotation: "Delete",
    previousPage: "Previous page",
    nextPage: "Next page",
    comicMode: "Comic layout",
    comicSingle: "Single page",
    comicContinuous: "Continuous",
    comicFit: "Page fit",
    comicFitWidth: "Fit width",
    comicFitPage: "Fit page",
    comicDirection: "Reading direction",
    comicLtr: "Left to right",
    comicRtl: "Right to left / Manga",
    comicPageError: "This comic page could not be displayed.",
    comicSeeOriginal: "See original",
    comicSeeTranslation: "See translation",
    comicTranslating: "Translating…",
    comicDownloadingLanguage: "Downloading",
    comicDownloadingHint: "Getting the language, first time only",
    comicTryAgain: "Try again",
    comicQuote: "Quote",
    comicNote: "Note",
    selectionActions: "Selection actions",
    consult: "Look up",
    colorYellow: "Yellow",
    colorPink: "Pink",
    colorBlue: "Blue",
    colorGreen: "Green",
    colorPurple: "Purple",
    toolPen: "Pen",
    toolMarker: "Highlighter",
    toolEraser: "Eraser",
    freehandHint: "Draw freehand on the page",
    undo: "Undo",
    redo: "Redo",
    strokeWidth: "Stroke width",
    typographyFont: "Font",
    typographyOriginal: "Original",
    typographySerif: "Serif",
    typographySans: "Sans serif",
    typographyMono: "Monospace",
    typographyLineHeight: "Line spacing",
    typographyMargins: "Margins",
    typographyNarrow: "Narrow",
    typographyMedium: "Medium",
    typographyWide: "Wide",
    typographyAlignment: "Alignment",
    typographyJustify: "Justified",
    typographyLeft: "Left",
    chapter: "Chapter",
    clearSearch: "Clear search",
    previousResult: "Previous result",
    nextResult: "Next result",
    showResults: "Show results",
    closeSearch: "Close search",
    searchHint: "Type a word or phrase and press search.",
    display: "Display",
    fontSize: "Font size",
    decreaseFont: "Decrease font size",
    increaseFont: "Increase font size",
    chapterScroll: "Continuous",
    closeSettings: "Close settings",
    closeMore: "Close more actions",
    documentActions: "Document actions",
    closeDocumentActions: "Close document actions",
    share: "Share",
    export: "Export",
    goToPage: "Go to page",
    goToChapter: "Go to chapter",
    pageNumber: "Page number",
    chapterNumber: "Chapter number",
    go: "Go",
    closeNavigation: "Close navigation",
    dragToClose: "Drag down to close",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
  },
  "pt-BR": {
    pages: "Páginas",
    contents: "Conteúdo",
    progress: "Progresso",
    search: "Buscar",
    notes: "Notas",
    select: "Selecionar",
    underline: "Sublinhar",
    squiggly: "Ondulado",
    strikeout: "Riscado",
    ink: "Tinta",
    color: "Cor",
    tools: "Ferramentas",
    read: "Ler",
    edit: "Editar",
    done: "Concluir",
    page: "Página",
    summary: "Sumário",
    pagesTab: "Páginas",
    summaryTab: "Sumário",
    searchPlaceholder: "Buscar no texto…",
    searchGo: "Buscar",
    allResults: "Todos os resultados",
    results: "resultados",
    searching: "Buscando…",
    noResults: "Nenhum resultado.",
    noSummary: "Sem sumário.",
    noAnnotations: "Nenhuma anotação ainda.",
    untitled: "Sem título",
    pageTransition: "Transição de página",
    continuous: "Contínuo",
    pageByPage: "Página por página",
    layout: "Layout",
    singlePage: "Página única",
    doublePage: "Página dupla",
    rotate: "Girar",
    clockwise: "Sentido horário",
    counterclockwise: "Sentido anti-horário",
    rotationOriginal: "Original / 0°",
    zoom: "Zoom",
    highlight: "Destacar",
    strike: "Riscar",
    text: "Texto",
    note: "Nota",
    editNote: "Editar nota",
    notePlaceholder: "Escreva sua nota…",
    cancel: "Cancelar",
    save: "Salvar",
    language: "Idioma",
    english: "Inglês",
    portuguese: "Português (BR)",
    appearance: "Aparência",
    light: "Claro",
    dark: "Escuro",
    pageTheme: "Tema da página",
    themeOriginal: "Original",
    themeSepia: "Sépia",
    themeDark: "Escuro",
    themeContrast: "Contraste",
    info: "Informações",
    more: "Mais",
    close: "Fechar",
    copy: "Copiar",
    selectAll: "Selecionar tudo",
    define: "Definir",
    translate: "Traduzir",
    defineSingleWordHint: "Selecione apenas uma palavra para definir.",
    annotate: "Anotar",
    annotationHighlight: "Destacar",
    annotationUnderline: "Sublinhar",
    annotationStrikeout: "Riscar",
    annotationSquiggly: "Ondulado",
    annotationNote: "Nota",
    annotationColor: "Cor",
    annotationIndicatorOnly: "Somente indicador",
    deleteAnnotationConfirmation: "Apagar esta marcação e sua nota?",
    deleteAnnotation: "Apagar",
    previousPage: "Página anterior",
    nextPage: "Próxima página",
    comicMode: "Layout do quadrinho",
    comicSingle: "Página única",
    comicContinuous: "Contínuo",
    comicFit: "Ajuste da página",
    comicFitWidth: "Ajustar à largura",
    comicFitPage: "Ajustar à página",
    comicDirection: "Direção de leitura",
    comicLtr: "Esquerda para direita",
    comicRtl: "Direita para esquerda / Mangá",
    comicPageError: "Não foi possível exibir esta página do quadrinho.",
    comicSeeOriginal: "Ver original",
    comicSeeTranslation: "Ver tradução",
    comicTranslating: "Traduzindo…",
    comicDownloadingLanguage: "Baixando",
    comicDownloadingHint: "Baixando o idioma, só na primeira vez",
    comicTryAgain: "Tentar de novo",
    comicQuote: "Citar",
    comicNote: "Anotar",
    selectionActions: "Ações da seleção",
    consult: "Consultar",
    colorYellow: "Amarelo",
    colorPink: "Rosa",
    colorBlue: "Azul",
    colorGreen: "Verde",
    colorPurple: "Roxo",
    toolPen: "Caneta",
    toolMarker: "Marca-texto",
    toolEraser: "Borracha",
    freehandHint: "Desenhe à mão livre sobre a página",
    undo: "Desfazer",
    redo: "Refazer",
    strokeWidth: "Espessura",
    typographyFont: "Fonte",
    typographyOriginal: "Original",
    typographySerif: "Serifada",
    typographySans: "Sem serifa",
    typographyMono: "Monoespaçada",
    typographyLineHeight: "Espaçamento entre linhas",
    typographyMargins: "Margens",
    typographyNarrow: "Estreita",
    typographyMedium: "Média",
    typographyWide: "Larga",
    typographyAlignment: "Alinhamento",
    typographyJustify: "Justificado",
    typographyLeft: "À esquerda",
    chapter: "Capítulo",
    clearSearch: "Limpar busca",
    previousResult: "Resultado anterior",
    nextResult: "Próximo resultado",
    showResults: "Ver resultados",
    closeSearch: "Fechar busca",
    searchHint: "Digite uma palavra ou frase e toque em buscar.",
    display: "Exibição",
    fontSize: "Tamanho da fonte",
    decreaseFont: "Diminuir tamanho da fonte",
    increaseFont: "Aumentar tamanho da fonte",
    chapterScroll: "Rolagem por capítulo",
    closeSettings: "Fechar configurações",
    closeMore: "Fechar mais ações",
    documentActions: "Ações do documento",
    closeDocumentActions: "Fechar ações do documento",
    share: "Compartilhar",
    export: "Exportar",
    goToPage: "Ir para página",
    goToChapter: "Ir para capítulo",
    pageNumber: "Número da página",
    chapterNumber: "Número do capítulo",
    go: "Ir",
    closeNavigation: "Fechar navegação",
    dragToClose: "Arraste para baixo para fechar",
    zoomIn: "Aumentar zoom",
    zoomOut: "Diminuir zoom",
  },
};

export const getStrings = (locale: Locale | undefined) =>
  STRINGS[locale ?? "en"] ?? STRINGS.en;
