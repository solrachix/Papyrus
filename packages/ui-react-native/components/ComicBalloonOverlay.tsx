import React, { useEffect, useRef } from "react";
import { Animated, BackHandler, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { IconTranslate } from "../icons";
import { getBalloonTarget, type BalloonRect } from "./comicBalloonLayout";

const DURATION_MS = 180;
const ACTION_HEIGHT = 44;
const ACTION_GAP = 14;

export type ComicBalloon = BalloonRect & {
  /** 1-based page. */
  page: number;
  /** Local picture of the balloon, replaced when another one opens. */
  uri: string;
  /** The picture has the shape of the balloon, with a transparent background. */
  shaped?: boolean;
};

/** The tapped balloon grows over the dimmed page; any tap closes it. */
export function ComicBalloonOverlay({
  balloon,
  container,
  closeLabel,
  translateLabel,
  onClose,
  onTranslate,
}: {
  balloon: ComicBalloon;
  container: { width: number; height: number };
  closeLabel: string;
  translateLabel: string;
  onClose: () => void;
  onTranslate?: () => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const target = getBalloonTarget(balloon, container);

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [balloon.uri, progress]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  if (!target) return null;
  const from = (start: number, end: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });

  return (
    <View style={StyleSheet.absoluteFill} testID="papyrus-comic-balloon" accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
      <Animated.View
        pointerEvents="none"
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
        <Animated.Image source={{ uri: balloon.uri }} resizeMode="stretch" fadeDuration={0} style={styles.image} />
      </Animated.View>
      {onTranslate ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.actions, { top: target.y + target.height + ACTION_GAP, opacity: progress }]}
        >
          <Pressable
            style={styles.action}
            onPress={onTranslate}
            accessibilityRole="button"
            accessibilityLabel={translateLabel}
            testID="papyrus-comic-balloon-translate"
          >
            <IconTranslate size={18} color="#111827" />
            <Text style={styles.actionText}>{translateLabel}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0, 0, 0, 0.62)" },
  picture: { position: "absolute" },
  framed: { borderRadius: 16, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  actions: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  action: {
    minHeight: ACTION_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: ACTION_HEIGHT / 2,
    backgroundColor: "#ffffff",
  },
  actionText: { color: "#111827", fontSize: 15, fontWeight: "600" },
});
