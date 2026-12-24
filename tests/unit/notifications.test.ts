import { describe, expect, it } from "vitest";
import {
  appLink,
  isVisibleTo,
  notificationIcon,
  outsideLink,
  timeAgo,
} from "@/features/notifications/notifications";

const QI = "/dashboard/quality-international";

describe("notification bell", () => {
  it("hides money and closed pages from trainers and in Trainer Mode", () => {
    const paid = { kind: "payment_submitted", link: null };
    const reminder = { kind: "payment_reminder", link: "/dashboard/individual/training-payment" };
    const enquiry = { kind: "website_enquiry", link: `${QI}/enquiries` };
    const training = { kind: "trainer_assigned", link: `${QI}/assign-programmes` };
    const seen = (role: "trainer" | "employee" | "individual", mode: "admin" | "trainer") =>
      [paid, reminder, enquiry, training].map((n) => isVisibleTo(n, role, mode));
    expect(seen("trainer", "admin")).toEqual([false, false, false, true]);
    expect(seen("employee", "trainer")).toEqual([false, false, false, true]);
    expect(seen("employee", "admin")).toEqual([true, true, true, true]);
    expect(seen("individual", "admin")).toEqual([true, true, true, true]);
  });

  it("opens only pages of the app or web addresses", () => {
    expect(appLink("/dashboard/individual/evaluations")).toBe("/dashboard/individual/evaluations");
    expect(appLink("//evil.test")).toBeNull();
    expect(outsideLink("https://zoom.us/j/1")).toBe("https://zoom.us/j/1");
    expect(outsideLink("javascript:alert(1)")).toBeNull();
  });

  it("gives reminders a clock and unknown kinds a bell", () => {
    expect(notificationIcon("payment_reminder")).toBe("clock");
    expect(notificationIcon("payment_link")).toBe("rupee");
    expect(notificationIcon("general")).toBe("bell");
  });

  it("tells how long ago it came", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    expect(timeAgo("2026-12-23T11:59:40Z", now)).toBe("Just now");
    expect(timeAgo("2026-12-23T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-12-23T09:00:00Z", now)).toBe("3 hr ago");
    expect(timeAgo("2026-12-22T09:00:00Z", now)).toBe("Yesterday");
    expect(timeAgo("2026-12-01T09:00:00Z", now)).toBe("1 Dec 2026");
  });
});
