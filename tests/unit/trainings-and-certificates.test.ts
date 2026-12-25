import { describe, expect, it } from "vitest";
import { proofSubmissionKey } from "@/features/payments/payer-group";
import { certificatePdfFileName } from "@/lib/certificates/html-to-pdf";
import { certificateOfTraining } from "@/lib/certificates/match";
import { certificatePaymentState } from "@/lib/certificates/payment-gate";
import { formatDate, formatDateTime, todayIso } from "@/lib/format-date";
import { formatInrShort } from "@/lib/invoices/money";
import { toTrainingMode, trainingPlaceLabel } from "@/lib/meetings/links";
import { individualsLabel, plainTrainingTitle } from "@/lib/trainings/title";

describe("the certificate of a training", () => {
  const cert = (id: string, extra = {}) => ({
    id,
    training_request_id: null as string | null,
    session_id: null as string | null,
    programme_id: "iso",
    issued_at: "2026-06-10T08:00:00.000Z",
    ...extra,
  });
  const training = (id: string, extra = {}) => ({
    id,
    session_id: null as string | null,
    programme_id: "iso",
    training_date: "2026-06-09",
    ...extra,
  });

  it("is never the one from an earlier training of the same programme", () => {
    const first = cert("c1", { training_request_id: "june" });
    expect(certificateOfTraining([first], training("june"))?.id).toBe("c1");
    expect(certificateOfTraining([first], training("december"))).toBeUndefined();
  });

  it("is found by its session, or by its programme when it is older", () => {
    const bySession = cert("c1", { session_id: "s1" });
    expect(certificateOfTraining([bySession], training("a", { session_id: "s1" }))?.id).toBe("c1");
    expect(certificateOfTraining([bySession], training("a", { session_id: "s2" }))).toBeUndefined();

    const old = cert("c2");
    expect(certificateOfTraining([old], training("june"))?.id).toBe("c2");
    expect(
      certificateOfTraining([old], training("december", { training_date: "2026-12-24" })),
    ).toBeUndefined();
    expect(certificateOfTraining([old], training("x", { programme_id: "other" }))).toBeUndefined();
  });
});

describe("releasing a certificate", () => {
  const charge = (amount_cents: number, payment_status: "pending" | "link_sent" | "paid" | "waived") => ({
    amount_cents,
    payment_status,
  });

  it("waits for charges to be saved and paid", () => {
    expect(certificatePaymentState([])).toBe("not_charged");
    expect(certificatePaymentState([charge(500000, "link_sent")])).toBe("due");
    expect(certificatePaymentState([charge(500000, "paid"), charge(100, "pending")])).toBe("due");
    expect(certificatePaymentState([charge(500000, "paid")])).toBe("clear");
    expect(certificatePaymentState([charge(500000, "waived")])).toBe("clear");
    expect(certificatePaymentState([charge(0, "pending")])).toBe("clear");
  });

  it("names the PDF after the training and the learner, for every computer", () => {
    expect(certificatePdfFileName("Certificate — ISO/IEC 17025:2017 Awareness", "Asha Rao")).toBe(
      "Certificate - ISO IEC 17025 2017 Awareness - Asha Rao.pdf",
    );
    expect(certificatePdfFileName("", null)).toBe("certificate.pdf");
  });
});

describe("where a training takes place", () => {
  const session = (mode: string | null, location: string | null, meeting_platform: string | null) => ({
    mode,
    location,
    meeting_platform,
  });

  it("shows the venue, the platform, or both", () => {
    expect(trainingPlaceLabel(session("onsite", "Hall 2, Pune", null))).toBe("Hall 2, Pune");
    expect(trainingPlaceLabel(session("online", "Zoom Meeting", "zoom"))).toBe("Zoom Meeting");
    expect(trainingPlaceLabel(session("hybrid", "Hall 2, Pune", "zoom"))).toBe(
      "Hall 2, Pune or Zoom Meeting",
    );
    expect(trainingPlaceLabel(session(null, null, null))).toBe("—");
  });

  it("reads the mode in any spelling", () => {
    expect(toTrainingMode(" Onsite ")).toBe("onsite");
    expect(toTrainingMode("HYBRID")).toBe("hybrid");
    expect(toTrainingMode(null)).toBe("online");
  });
});

describe("names on the lists", () => {
  it("shows a training without the word before it", () => {
    expect(plainTrainingTitle("Request: ISO 15189")).toBe("ISO 15189");
    expect(plainTrainingTitle("Assigned: ISO 15189")).toBe("ISO 15189");
    expect(plainTrainingTitle("Requesting Samples")).toBe("Requesting Samples");
  });

  it("names the learner only when they asked for themselves", () => {
    const own = { org_id: "shared", requested_by: "asha", employee_ids: ["asha"] };
    expect(individualsLabel(own, "Asha Rao")).toBe("Asha Rao");
    const byStaff = { org_id: "shared", requested_by: "staff", employee_ids: ["asha", "ravi"] };
    expect(individualsLabel(byStaff, "Staff Member")).toBe("Individual Learners");
    expect(individualsLabel({ ...byStaff, org_id: null }, "Staff Member")).toBe(
      "Several Organizations",
    );
  });

  it("writes amounts with paise only when there are any", () => {
    expect(formatInrShort(950000)).toBe("₹9,500");
    expect(formatInrShort(13983060)).toBe("₹1,39,830.60");
    expect(formatInrShort(0)).toBe("₹0");
  });

  it("gives a date without a time no invented time", () => {
    expect(formatDateTime("2026-12-28")).toBe(formatDate("2026-12-28"));
    expect(formatDateTime("2026-12-28T08:52:00.000Z")).not.toBe(formatDate("2026-12-28"));
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

it("one payment proof is counted once for the people it pays for", () => {
  const row = (user_id: string, extra = {}) => ({
    training_request_id: "t",
    proof_submitted_by: "admin" as string | null,
    user_id,
    payment_reference: "UTR1" as string | null,
    ...extra,
  });
  expect(proofSubmissionKey(row("a"))).toBe(proofSubmissionKey(row("b")));
  expect(proofSubmissionKey(row("a", { payment_reference: "UTR2" }))).not.toBe(
    proofSubmissionKey(row("a")),
  );
  expect(proofSubmissionKey(row("a", { proof_submitted_by: null }))).not.toBe(
    proofSubmissionKey(row("b", { proof_submitted_by: null })),
  );
});
