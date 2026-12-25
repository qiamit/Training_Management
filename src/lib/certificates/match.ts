import type { Certificate } from "../firebase/types";

type CertifiedTraining = {
  id: string;
  session_id: string | null | undefined;
  programme_id: string | null | undefined;
  training_date: string | null | undefined;
};

/**
 * The certificate a trainee received for one training. People repeat a
 * programme (refresher courses), so the programme alone does not decide:
 * renewing the wrong one would replace the certificate of the earlier training.
 */
export function certificateOfTraining<
  T extends Pick<
    Certificate,
    "training_request_id" | "session_id" | "programme_id" | "issued_at"
  >,
>(certificates: T[], training: CertifiedTraining): T | undefined {
  return (
    certificates.find((c) => c.training_request_id === training.id) ??
    // Older certificates carry no training.
    certificates.find((c) => {
      if (c.training_request_id) return false;
      if (c.session_id) return c.session_id === training.session_id;
      return (
        (c.programme_id ?? null) === (training.programme_id ?? null) &&
        c.issued_at.slice(0, 10) >= (training.training_date ?? "").slice(0, 10)
      );
    })
  );
}
