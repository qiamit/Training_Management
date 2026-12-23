import { expect, it } from "vitest";
import { sessionMovedToDay } from "@/lib/trainings/session-day";

const session = {
  starts_at: "2026-12-26T04:30:00.000Z", // 10:00 in India
  ends_at: "2026-12-26T06:30:00.000Z",
};

it("a session moves to the new day at the same time in India", () => {
  expect(sessionMovedToDay(session, "2027-01-02")).toEqual({
    starts_at: "2027-01-02T04:30:00.000Z",
    ends_at: "2027-01-02T06:30:00.000Z",
  });
  // 1:00 AM in India is still the day before in UTC.
  expect(sessionMovedToDay({ starts_at: "2026-12-25T19:30:00.000Z" }, "2026-12-28")).toEqual({
    starts_at: "2026-12-27T19:30:00.000Z",
  });
});

it("nothing changes on the same day or without a time", () => {
  expect(sessionMovedToDay(session, "2026-12-26")).toBeNull();
  expect(sessionMovedToDay({ starts_at: null }, "2026-12-26")).toBeNull();
  expect(sessionMovedToDay(session, "")).toBeNull();
});
