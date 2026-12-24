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

export type TrainingMode = "online" | "onsite" | "hybrid";

export const TRAINING_MODES: ReadonlyArray<{ value: TrainingMode; label: string }> = [
  { value: "online", label: "Online" },
  { value: "onsite", label: "Onsite" },
  { value: "hybrid", label: "Hybrid" },
];

export function trainingMode(value: string | null | undefined): TrainingMode {
  return value === "onsite" || value === "hybrid" ? value : "online";
}

/** Platform names, which older online sessions also hold as their location. */
const PLATFORM_NAMES = new Set([
  "Zoom Meeting",
  "Google Meet",
  "Webex",
  "Microsoft Teams",
  "Online Meeting",
  "Other",
]);

/** Where a training happens: the platform, the venue, or both when hybrid. */
export function trainingPlaceLabel(
  platform: string | null | undefined,
  location: string | null | undefined,
): string {
  const venue = location?.trim() && !PLATFORM_NAMES.has(location.trim()) ? location.trim() : "";
  const online = platform
    ? platform === "in_app"
      ? "Online Meeting"
      : meetingPlatformLabel(platform)
    : "";
  return [online, venue].filter(Boolean).join(" + ") || location?.trim() || "—";
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A completed training keeps its meeting link for the day it is held only. */
export function showsMeetingLink(
  status: string | null | undefined,
  startsAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (status !== "completed") return true;
  const start = startsAt ? new Date(startsAt).getTime() : Number.NaN;
  return !Number.isNaN(start) && now < start + DAY_MS;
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
