import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Strings } from "../i18n/locales";
import type { Palette } from "../theme";
import { LineIcon } from "./line-icon";
import { LUCIDE_ICONS } from "./lucide-icons";

interface ErrorViewProps {
  offline: boolean;
  strings: Strings;
  palette: Palette;
  background: string;
  onRetry(): void;
}

/** In place of a page that could not load: why, and a way to try again. */
export const ErrorView = ({ offline, strings, palette, background, onRetry }: ErrorViewProps) => (
  <View style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: background }]}>
    <View style={[styles.icon, { backgroundColor: palette.muted }]}>
      <LineIcon
        shapes={offline ? LUCIDE_ICONS.wifiOff : LUCIDE_ICONS.alert}
        color={palette.textMuted}
        size={24}
        viewBox={24}
        strokeWidth={2}
      />
    </View>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
      {offline ? strings.offlineTitle : strings.errorTitle}
    </Text>
    <Text style={[styles.body, { color: palette.textMuted }]}>
      {offline ? strings.offlineBody : strings.pageLoadError}
    </Text>
    <Pressable
      accessibilityRole="button"
      onPress={onRetry}
      android_ripple={{ color: palette.muted, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.ink },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, { color: palette.onInk }]}>{strings.retry}</Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 8,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
    textAlign: "center",
  },
  body: {
    fontSize: 15,
    lineHeight: 20,
    textAlign: "center",
    maxWidth: 320,
  },
  button: {
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
