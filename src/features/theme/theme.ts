import type { CSSProperties } from "react";

/** Apple's system colours in the shades that keep white text readable. */
export const ACCENT_COLORS = [
  { name: "Blue", value: "#0071e3", ink: "#0066cc", dark: "#409cff" },
  { name: "Purple", value: "#8944ab", ink: "#7a3a9a", dark: "#da8fff" },
  { name: "Pink", value: "#d30f45", ink: "#b80d3c", dark: "#ff6482" },
  { name: "Orange", value: "#c93400", ink: "#ad2d00", dark: "#ffb340" },
  { name: "Green", value: "#1f7a34", ink: "#1a692c", dark: "#30db5b" },
  { name: "Graphite", value: "#636366", ink: "#515154", dark: "#aeaeb2" },
] as const;

export const THEME_MODES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
] as const;

export type ThemeMode = (typeof THEME_MODES)[number]["value"];
export type Appearance = "light" | "dark";
export type ThemeSettings = { accent: string; mode: ThemeMode };

export const THEME_UPDATED_EVENT = "qi-theme-updated";

/**
 * Saved colours from before this setting did anything (an old indigo default)
 * and anything outside the palette fall back to Apple blue.
 */
export function resolveAccent(value: string | null | undefined) {
  const saved = value?.trim().toLowerCase();
  return ACCENT_COLORS.find((c) => c.value === saved) ?? ACCENT_COLORS[0];
}

export function resolveMode(value: string | null | undefined): ThemeMode {
  return THEME_MODES.find((m) => m.value === value)?.value ?? "light";
}

export function accentStyle(accent: string, appearance: Appearance) {
  const color = resolveAccent(accent);
  return {
    "--color-accent": color.value,
    "--color-accent-hover": `color-mix(in srgb, ${color.value} 90%, white)`,
    "--color-accent-ink": appearance === "dark" ? color.dark : color.ink,
  } as CSSProperties;
}
