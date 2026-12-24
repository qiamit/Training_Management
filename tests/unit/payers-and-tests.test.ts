import { describe, expect, it } from "vitest";
import {
  payerGroupUserIds,
  payerState,
  validateProofInput,
} from "@/features/payments/payer-group";
import {
  flattenQuestionsFromAsset,
  sameQuestions,
  usesGeneralQuestions,
} from "@/lib/evaluations/question-paper";

describe("who pays", () => {
  const people = [
    { id: "admin", org_id: "acme", role: "org_admin" as const },
    { id: "worker", org_id: "acme", role: "org_employee" as const },
    { id: "other", org_id: "zeta", role: "org_employee" as const },
    { id: "solo1", org_id: "independent-org", role: "individual" as const },
    { id: "solo2", org_id: "independent-org", role: "individual" as const },
  ];
  const types = { acme: "tenant", zeta: "tenant", "independent-org": "independent" } as const;

  it("bills an organization once for its own people only", () => {
    expect(payerGroupUserIds("worker", people, types)).toEqual(["admin", "worker"]);
  });

  it("never groups individual learners", () => {
    expect(payerGroupUserIds("solo1", people, types)).toEqual(["solo1"]);
  });

  it("is paid only when every charge is paid", () => {
    const row = (payment_status: "paid" | "submitted" | "link_sent" | "waived") => ({
      payment_status,
      rejection_reason: null,
      amount_cents: 100,
    });
    expect(payerState([row("paid"), row("waived")])).toBe("paid");
    expect(payerState([row("paid"), row("submitted")])).toBe("submitted");
    expect(payerState([row("paid"), row("link_sent")])).toBe("awaiting");
  });

  it("refuses a proof without a reference or from the future", () => {
    const proof = { reference: "UTR1", method: "upi", paidOn: "2026-12-23", today: "2026-12-23" };
    expect(validateProofInput(proof)).toBeNull();
    expect(validateProofInput({ ...proof, reference: " " })).toMatch(/UTR/);
    expect(validateProofInput({ ...proof, paidOn: "2026-12-24" })).toMatch(/future/);
  });
});

describe("question papers", () => {
  const paper = {
    sections: [
      {
        questions: [
          { text: " What is a nonconformity? ", marks: 2, options: ["A", "B"], correctOptionIndex: 1 },
          { text: "Explain one audit finding.", marks: 5 },
          { text: "  " },
        ],
      },
    ],
  };

  it("reads the questions of a paper made in the app", () => {
    expect(flattenQuestionsFromAsset(paper)).toMatchObject([
      { id: "q-1", text: "What is a nonconformity?", type: "mcq", correctOptionIndex: 1 },
      { id: "q-2", type: "text", marks: 5 },
    ]);
  });

  it("finds none in an uploaded file, so it cannot be sent", () => {
    for (const content of [null, undefined, "", {}, { sections: [] }, { questions: [] }]) {
      expect(flattenQuestionsFromAsset(content)).toEqual([]);
    }
  });

  it("keeps saved answers only when the questions are the same", () => {
    const questions = flattenQuestionsFromAsset(paper);
    expect(sameQuestions(questions, structuredClone(questions))).toBe(true);
    expect(sameQuestions(questions, questions.slice(0, 1))).toBe(false);
    expect(usesGeneralQuestions(questions)).toBe(false);
  });
});
