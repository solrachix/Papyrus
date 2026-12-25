import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, BackHandler, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { blankComicBalloon, type BlankComicBalloon } from "@papyrus-sdk/engine-native";
import { IconPencilLine, IconQuote, IconTranslate } from "../icons";
import { getBalloonTarget, inkFor, layoutBalloonText, type BalloonRect } from "./comicBalloonLayout";

const DURATION_MS = 180;
const ACTION_HEIGHT = 44;
const ACTION_GAP = 14;
/** The second tap of a double tap lands on the balloon that has just opened. */
const SETTLE_MS = 320;

export type ComicBalloonSource = {
  /** Local picture of the balloon, replaced when another one opens. */
  uri: string;
  /** 1-based page. */
  page: number;
};

export type ComicBalloon = BalloonRect &
  ComicBalloonSource & {
    /** The picture has the shape of the balloon, with a transparent background. */
    shaped?: boolean;
  };

/** What the host has for the balloon `uri`. */
export type ComicBalloonTranslation = { uri: string } & (
  | {
      status: "loading";
      /** The language is being downloaded: `progress` from 0 to 1, or null when unknown. */
      downloading?: boolean;
      progress?: number | null;
    }
  | { status: "done"; text: string }
  /** Nothing to put in the balloon: no text, already in the language, or a failure to try again. */
  | { status: "message"; message: string; retry?: boolean }
);

type OverlayStrings = {
  translate: string;
  comicSeeOriginal: string;
  comicSeeTranslation: string;
  comicTranslating: string;
  comicDownloadingLanguage: string;
  comicDownloadingHint: string;
  comicTryAgain: string;
  comicQuote: string;
  comicNote: string;
};

/**
 * The tapped balloon grows over the dimmed page. Its translation is written in the
 * balloon itself, and a tap on it goes back to the original; a tap outside closes.
 */
export function ComicBalloonOverlay({
  balloon,
  container,
  closeLabel,
  strings,
  translated,
  onTranslatedChange,
  translation,
  onClose,
  onTranslate,
  onQuote,
  onNote,
}: {
  balloon: ComicBalloon;
  container: { width: number; height: number };
  closeLabel: string;
  strings: OverlayStrings;
  /** Whether the reader wants the translation. */
  translated: boolean;
  onTranslatedChange: (value: boolean) => void;
  translation: ComicBalloonTranslation | null;
  onClose: () => void;
  onTranslate?: (balloon: ComicBalloonSource) => void;
  onQuote?: (balloon: ComicBalloonSource) => void | Promise<void>;
  onNote?: (balloon: ComicBalloonSource) => void | Promise<void>;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const target = getBalloonTarget(balloon, container);
  const { uri, page } = balloon;
  const openedAt = useRef(0);
  const [blank, setBlank] = useState<{ uri: string; picture: BlankComicBalloon | null } | null>(null);
  const [busy, setBusy] = useState<"quote" | "note" | null>(null);
  const wanted = translated && Boolean(onTranslate);
  const onTranslateRef = useRef(onTranslate);
  onTranslateRef.current = onTranslate;

  useEffect(() => {
    openedAt.current = Date.now();
    setBusy(null);
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [uri, progress]);

  // Asked once per balloon: going back and forth to the original reuses the answer.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted || asked.current === uri) return undefined;
    asked.current = uri;
    onTranslateRef.current?.({ uri, page });
    void blankComicBalloon(uri)
      .catch(() => null)
      .then((picture) => {
        if (asked.current === uri) setBlank({ uri, picture });
      });
    return undefined;
  }, [page, uri, wanted]);
  useEffect(() => () => { asked.current = null; }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const answer = translation?.uri === uri ? translation : null;
  const text = answer?.status === "done" ? answer.text : null;
  const cleared = blank?.uri === uri ? blank : null;
  const targetWidth = target?.width ?? 0;
  const targetHeight = target?.height ?? 0;
  const lettering = useMemo(
    () =>
      text && cleared?.picture
        ? layoutBalloonText(text, cleared.picture.rows, { width: targetWidth, height: targetHeight })
        : null,
    [cleared, targetHeight, targetWidth, text]
  );

  if (!target) return null;
  const from = (start: number, end: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const ready = Boolean(text && cleared);
  const showing = wanted && ready;
  const waiting = wanted && !ready && answer?.status !== "message";
  const message = wanted && answer?.status === "message" ? answer : null;
  const settled = () => Date.now() - openedAt.current > SETTLE_MS;
  const close = () => {
    if (settled()) onClose();
  };
  const act = (action: "quote" | "note", run: (source: ComicBalloonSource) => void | Promise<void>) => {
    if (busy) return;
    const done = run({ uri, page });
    if (!done) return;
    setBusy(action);
    void done.catch(() => undefined).then(() => setBusy(null));
  };
  const translate = () => {
    if (message?.retry) onTranslate?.({ uri, page });
    else onTranslatedChange(!wanted);
  };
  // Everything is here and being unpacked: the last stretch is no longer a download.
  const downloading = waiting && answer?.status === "loading" && Boolean(answer.downloading) && !((answer.progress ?? 0) >= 1);
  const percent =
    downloading && answer?.status === "loading" && typeof answer.progress === "number"
      ? ` ${Math.round(Math.max(0, answer.progress) * 100)}%`
      : "";
  const translateLabel = waiting
    ? downloading
      ? `${strings.comicDownloadingLanguage}${percent || "…"}`
      : strings.comicTranslating
    : message?.retry
      ? strings.comicTryAgain
      : showing
        ? strings.comicSeeOriginal
        : ready
          ? strings.comicSeeTranslation
          : strings.translate;
  // The words do not fit, or there is no clean paper: they go right below the balloon.
  const below = showing && !lettering ? text : message?.message;

  return (
    <View style={StyleSheet.absoluteFill} testID="papyrus-comic-balloon" accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel={closeLabel} />
      <Animated.View
        style={[
          styles.picture,
          balloon.shaped ? null : styles.framed,
          {
            left: target.x,
            top: target.y,
            width: target.width,
            height: target.height,
            transform: [
              { translateX: from(balloon.x + balloon.width / 2 - (target.x + target.width / 2), 0) },
              { translateY: from(balloon.y + balloon.height / 2 - (target.y + target.height / 2), 0) },
              { scale: from(balloon.width / target.width, 1) },
            ],
          },
        ]}
      >
        <Animated.Image source={{ uri }} resizeMode="stretch" fadeDuration={0} style={styles.image} />
        {showing && lettering && cleared?.picture ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="papyrus-comic-balloon-translated" accessible accessibilityLabel={text ?? undefined}>
            <Animated.Image source={{ uri: cleared.picture.uri }} resizeMode="stretch" fadeDuration={0} style={styles.image} />
            {lettering.lines.map((line, index) => (
              <Text
                key={index}
                numberOfLines={1}
                adjustsFontSizeToFit
                allowFontScaling={false}
                style={[
                  styles.lettering,
                  {
                    left: line.x,
                    top: line.y,
                    width: line.width,
                    height: lettering.lineHeight,
                    fontSize: lettering.fontSize,
                    lineHeight: lettering.lineHeight,
                    color: inkFor(cleared.picture!.paper),
                  },
                ]}
              >
                {line.text}
              </Text>
            ))}
          </View>
        ) : null}
        <Pressable
          style={StyleSheet.absoluteFill}
          testID="papyrus-comic-balloon-picture"
          accessibilityRole="button"
          accessibilityLabel={ready ? (showing ? strings.comicSeeOriginal : strings.comicSeeTranslation) : closeLabel}
          onPress={() => {
            if (!settled()) return;
            if (ready) onTranslatedChange(!showing);
            else if (!waiting) onClose();
          }}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="box-none"
        style={[styles.below, { top: target.y + target.height + ACTION_GAP, opacity: progress }]}
      >
        {below ? (
          <View style={styles.message} accessibilityLiveRegion="polite">
            <Text style={styles.messageText}>{below}</Text>
          </View>
        ) : null}
        <View style={styles.actions} pointerEvents="box-none">
          {onTranslate && !(message && !message.retry) ? (
            <Action
              label={translateLabel}
              busy={waiting}
              onPress={translate}
              testID="papyrus-comic-balloon-translate"
              icon={<IconTranslate size={18} color="#111827" />}
            />
          ) : null}
          {onQuote ? (
            <Action
              label={strings.comicQuote}
              busy={busy === "quote"}
              onPress={() => act("quote", onQuote)}
              testID="papyrus-comic-balloon-quote"
              icon={<IconQuote size={17} color="#111827" />}
            />
          ) : null}
          {onNote ? (
            <Action
              label={strings.comicNote}
              busy={busy === "note"}
              onPress={() => act("note", onNote)}
              testID="papyrus-comic-balloon-note"
              icon={<IconPencilLine size={17} color="#111827" />}
            />
          ) : null}
        </View>
        {downloading ? <Text style={styles.hint}>{strings.comicDownloadingHint}</Text> : null}
      </Animated.View>
    </View>
  );
}

function Action({
  label,
  icon,
  busy,
  onPress,
  testID,
}: {
  label: string;
  icon: React.ReactNode;
  busy: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      style={styles.action}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      testID={testID}
    >
      {busy ? <ActivityIndicator size="small" color="#111827" /> : icon}
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0, 0, 0, 0.62)" },
  picture: { position: "absolute" },
  framed: { borderRadius: 16, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  lettering: { position: "absolute", textAlign: "center", fontWeight: "700", includeFontPadding: false },
  below: { position: "absolute", left: 16, right: 16, alignItems: "center", gap: 10 },
  message: { maxWidth: 420, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "#ffffff" },
  messageText: { color: "#111827", fontSize: 16, lineHeight: 22, textAlign: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  hint: { color: "#ffffff", fontSize: 13, lineHeight: 18, textAlign: "center" },
  action: {
    minHeight: ACTION_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: ACTION_HEIGHT / 2,
    backgroundColor: "#ffffff",
  },
  actionText: { color: "#111827", fontSize: 14, fontWeight: "600" },
});
