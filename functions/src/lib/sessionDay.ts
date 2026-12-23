type SessionTimes = { starts_at?: string | null; ends_at?: string | null };

const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

/**
 * New times that move a session to `day` (YYYY-MM-DD) and keep its clock time
 * in India. Null when it has no start time or is already on that day.
 * Same rule as src/lib/trainings/session-day.ts in the app.
 */
export function sessionMovedToDay(session: SessionTimes, day: string): SessionTimes | null {
  const start = Date.parse(session.starts_at ?? "");
  const target = Date.parse(day);
  if (Number.isNaN(start) || Number.isNaN(target)) return null;
  const shift = target - Date.parse(istDay.format(start));
  if (shift === 0) return null;
  const end = Date.parse(session.ends_at ?? "");
  return {
    starts_at: new Date(start + shift).toISOString(),
    ...(Number.isNaN(end) ? {} : { ends_at: new Date(end + shift).toISOString() }),
  };
}
