import { describe, expect, it } from "vitest";
import {
  certificateIsForSession,
  overallAttendance,
} from "../../src/features/evaluations/training-records";
import { showsMeetingLink, trainingPlaceLabel } from "../../src/lib/meetings/links";
import { formatDateTime } from "../../src/lib/format-date";

describe("attendance over several days", () => {
  it("is absent only when every marked day is absent", () => {
    const marks = overallAttendance([
      { user_id: "a", status: "absent" },
      { user_id: "a", status: "absent" },
      { user_id: "b", status: "absent" },
      { user_id: "b", status: "present" },
      { user_id: "c", status: "present" },
    ]);
    expect([marks.get("a"), marks.get("b"), marks.get("c"), marks.get("d")]).toEqual([
      "absent",
      "partial",
      "present",
      undefined,
    ]);
  });
});

describe("certificates of a repeated programme", () => {
  it("belong to the session they were issued for", () => {
    expect(certificateIsForSession({ session_id: "first" }, "second")).toBe(false);
    expect(certificateIsForSession({ session_id: "first" }, "first")).toBe(true);
  });
  it("without a session still match, as before", () => {
    expect(certificateIsForSession({ session_id: null }, "first")).toBe(true);
    expect(certificateIsForSession({ session_id: "first" }, null)).toBe(true);
  });
});

describe("where a training is held", () => {
  it("names the platform, the venue, or both", () => {
    expect(trainingPlaceLabel("zoom", "Zoom Meeting")).toBe("Zoom Meeting");
    expect(trainingPlaceLabel("other", "Other")).toBe("Online Meeting");
    expect(trainingPlaceLabel(null, "Hotel Dummy, Ludhiana")).toBe("Hotel Dummy, Ludhiana");
    expect(trainingPlaceLabel("zoom", "Hotel Dummy")).toBe("Zoom Meeting + Hotel Dummy");
    expect(trainingPlaceLabel(null, null)).toBe("—");
  });
  it("drops the meeting link once a completed training's day is over", () => {
    const start = "2026-12-24T04:30:00.000Z";
    const day = Date.parse(start);
    expect(showsMeetingLink("scheduled", start, day + 10 * 86_400_000)).toBe(true);
    expect(showsMeetingLink("completed", start, day + 3_600_000)).toBe(true);
    expect(showsMeetingLink("completed", start, day + 2 * 86_400_000)).toBe(false);
  });
});

describe("a training date without a time", () => {
  it("shows no invented time", () => {
    expect(formatDateTime("2026-12-24")).not.toMatch(/am|pm|:/i);
  });
});
