import { useEffect, useMemo, useState } from "react";
import { firebaseClient } from "@/lib/firebase/client";
import {
  accentStyle,
  resolveAccent,
  resolveMode,
  THEME_UPDATED_EVENT,
  type Appearance,
  type ThemeSettings,
} from "./theme";

const CACHE_KEY = "tm-theme";
const darkQuery = "(prefers-color-scheme: dark)";

function readCache(): ThemeSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
    return {
      accent: resolveAccent(saved.accent).value,
      mode: resolveMode(saved.mode),
    };
  } catch {
    return { accent: resolveAccent(null).value, mode: "light" };
  }
}

/** The company's Theme Setting, applied to every signed-in page. */
export function useAppTheme() {
  const [settings, setSettings] = useState<ThemeSettings>(readCache);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia(darkQuery).matches,
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data: org } = await firebaseClient
        .from("organizations")
        .select("id")
        .eq("type", "platform")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!org || cancelled) return;
      const { data, error } = await firebaseClient
        .from("company_settings")
        .select("theme_primary_color, theme_mode")
        .eq("org_id", (org as { id: string }).id)
        .maybeSingle();
      if (cancelled || error) return;
      const row = data as {
        theme_primary_color?: string | null;
        theme_mode?: string | null;
      } | null;
      const next = {
        accent: resolveAccent(row?.theme_primary_color).value,
        mode: resolveMode(row?.theme_mode),
      };
      setSettings(next);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      } catch {
        /* the theme still applies for this visit */
      }
    };
    void load();
    const onUpdated = () => void load();
    window.addEventListener(THEME_UPDATED_EVENT, onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(THEME_UPDATED_EVENT, onUpdated);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia(darkQuery);
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const appearance: Appearance =
    settings.mode === "dark" || (settings.mode === "system" && systemDark)
      ? "dark"
      : "light";
  const style = useMemo(
    () => accentStyle(settings.accent, appearance),
    [settings.accent, appearance],
  );
  return { appearance, style };
}
