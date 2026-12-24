import { describe, expect, it } from "vitest";
import { overallAttendance } from "../../src/features/evaluations/training-records";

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
