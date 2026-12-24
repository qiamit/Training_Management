/** Matching of attendance and certificates to one training. No Firebase here. */
import type {
  AttendanceStatus,
  Certificate,
  TrainingAttendance,
} from "../../lib/firebase/types";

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

/**
 * Whether a certificate belongs to a training's session. A programme can be
 * repeated (refresher), so programme and learner alone do not tell. Records
 * without a session, from before it was stored, still match by programme.
 */
export function certificateIsForSession(
  certificate: Pick<Certificate, "session_id">,
  sessionId: string | null | undefined,
): boolean {
  return !certificate.session_id || !sessionId || certificate.session_id === sessionId;
}
