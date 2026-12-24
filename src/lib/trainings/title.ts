import type { TrainingRequest } from "../firebase/types";

/** "Request: ISO 17025" and "Assigned: ISO 17025" are both "ISO 17025". */
export function plainTrainingTitle(title: string): string {
  return title.replace(/^(Request|Assigned):\s*/i, "").trim();
}

/** Who a training is for when it does not belong to one organization. */
export function individualsLabel(
  training: Pick<TrainingRequest, "org_id" | "requested_by" | "employee_ids">,
  requesterName: string | undefined,
): string {
  const { requested_by: requester, employee_ids: participants } = training;
  // Staff also assign trainings; then the requester is not a participant.
  if (requester && requesterName && participants?.includes(requester)) {
    return requesterName;
  }
  return training.org_id ? "Individual Learners" : "Several Organizations";
}
