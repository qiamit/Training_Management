/** Helpers for Zoom / Meet / Webex / Teams meeting links. */

export function externalMeetingHref(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/")) return value;
  // Reject clearly invalid stubs like "htttp//" or random text without a domain.
  if (!/^[a-z0-9.-]+\.[a-z]{2,}([/:].*)?$/i.test(value)) return null;
  return `https://${value}`;
}

export function meetingPlatformLabel(value: string | null | undefined) {
  switch (value) {
    case "zoom":
      return "Zoom Meeting";
    case "google_meet":
      return "Google Meet";
    case "webex":
      return "Webex";
    case "teams":
      return "Microsoft Teams";
    case "other":
      return "Online Meeting";
    default:
      return value || "—";
  }
}

export type TrainingMode = "online" | "onsite" | "hybrid";

export const TRAINING_MODES: ReadonlyArray<{ value: TrainingMode; label: string }> = [
  { value: "online", label: "Online" },
  { value: "onsite", label: "Onsite" },
  { value: "hybrid", label: "Hybrid" },
];

export function toTrainingMode(value: string | null | undefined): TrainingMode {
  const mode = value?.trim().toLowerCase();
  return TRAINING_MODES.find((m) => m.value === mode)?.value ?? "online";
}

/** Where a training takes place: its platform, its venue, or both. */
export function trainingPlaceLabel(session: {
  mode?: string | null;
  location: string | null;
  meeting_platform: string | null;
}): string {
  const { location, meeting_platform: platform } = session;
  const known = platform === "in_app" ? "Online Meeting" : meetingPlatformLabel(platform);
  if (known === "—") return location?.trim() || "—";
  if (toTrainingMode(session.mode) === "hybrid" && location?.trim()) {
    return `${location.trim()} or ${known}`;
  }
  return known;
}
