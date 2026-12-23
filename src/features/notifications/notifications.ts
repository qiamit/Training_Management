import type { IconName } from "@/components/icon";
import { effectiveQiMode, isQiPathAllowedForRole, type QiWorkspaceMode } from "@/lib/auth/roles";
import type { AppNotification, AppRole } from "@/lib/firebase/types";
import { formatDate } from "@/lib/format-date";

/** Page inside the app that a notification opens, or null. */
export function appLink(link: string | null | undefined): string | null {
  const value = link?.trim() ?? "";
  return value.startsWith("/dashboard/") ? value : null;
}

/** Address outside the app, such as a meeting link, or null. */
export function outsideLink(link: string | null | undefined): string | null {
  const value = link?.trim() ?? "";
  return /^https?:\/\//i.test(value) ? value : null;
}

/**
 * Trainers, and staff working in Trainer Mode, never see anything about money
 * or about pages that are closed to them.
 */
export function isVisibleTo(
  notification: Pick<AppNotification, "kind" | "link">,
  role: AppRole,
  qiMode: QiWorkspaceMode,
): boolean {
  if (effectiveQiMode(role, qiMode) !== "trainer") return true;
  if (notification.kind.startsWith("payment")) return false;
  const path = appLink(notification.link)?.split(/[?#]/)[0];
  return !path || isQiPathAllowedForRole(role, path, qiMode);
}

const ICONS: Record<string, IconName> = {
  website_enquiry: "globe",
  training_request: "inbox",
  request_approved: "completed",
  request_rejected: "warning",
  training_scheduled: "calendar",
  training_assignment: "book",
  training_invitation: "video",
  trainer_assigned: "trainer",
  evaluation_invite: "checklist",
  test_submitted: "checklist",
  test_result: "chart",
  certificate_issued: "certificate",
};

export function notificationIcon(kind: string): IconName {
  if (kind.endsWith("_reminder")) return "clock";
  if (kind.startsWith("payment")) return "rupee";
  return ICONS[kind] ?? "bell";
}

/** "Just now", "5 min ago", "3 hr ago", "Yesterday", then the date. */
export function timeAgo(value: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  if (hours < 48) return "Yesterday";
  return formatDate(value);
}
