/** What attendance says about a trainee. No Firebase here. */
import type { AttendanceStatus, TrainingAttendance } from "../../lib/firebase/types";

const KNOWN = new Set<string>(["absent", "partial", "present"]);

/**
 * One mark per learner over all training days: absent only when absent on every
 * marked day, present only when present on every one, otherwise partial.
 */
export function overallAttendance(
  marks: Array<Pick<TrainingAttendance, "user_id" | "status">>,
): Map<string, AttendanceStatus> {
  const result = new Map<string, AttendanceStatus>();
  for (const { user_id, status } of marks) {
    if (!KNOWN.has(status)) continue;
    const seen = result.get(user_id);
    result.set(user_id, seen === undefined || seen === status ? status : "partial");
  }
  return result;
}
