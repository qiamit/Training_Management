import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  loadPayerGroup,
  submitPaymentProof,
  verifyPayerGroup,
} from "@/features/payments/payment-actions";
import {
  loadCertificateVerification,
  saveCertificateVerification,
} from "@/lib/certificates/verification";
import { firebaseClient } from "@/lib/firebase/client";
import { firebaseAuth, firestore, usingEmulators } from "@/lib/firebase/config";
import type { Invoice, TrainingParticipantPayment } from "@/lib/firebase/types";
import { voidInvoice } from "@/lib/invoices/training-payment-invoice";
import { NOW, organization, payment, profile, seed, startRules } from "./setup";

// The app's own code, signed in through its own client, with the real rules.
if (!usingEmulators) throw new Error("The app is not pointed at the emulators.");

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await startRules();
});
afterAll(async () => {
  await signOut(firebaseAuth);
  await env.cleanup();
});

async function signInAs(role: string, orgId: string, extra = {}): Promise<string> {
  const email = `${crypto.randomUUID()}@example.test`;
  const { user } = await createUserWithEmailAndPassword(firebaseAuth, email, "Test!2026pass");
  await seed(env, { [`profiles/${user.uid}`]: profile(user.uid, role, orgId, extra) });
  return user.uid;
}

const billing = {
  "organizations/platform-org": organization("platform-org", "platform", {
    gst_number: "07ABCDE1234F1Z5",
    state: "Delhi",
  }),
  "company_settings/platform-org": {
    org_id: "platform-org",
    invoice_gst_applicable: true,
    invoice_gst_rate_percent: 18,
    created_at: NOW,
  },
};

async function paymentRow(id: string) {
  const snap = await getDoc(doc(firestore, "training_participant_payments", id));
  return snap.data() as TrainingParticipantPayment;
}

describe("payment to invoice", () => {
  beforeEach(async () => {
    await env.clearFirestore();
    await seed(env, {
      ...billing,
      "organizations/independent-org": organization("independent-org", "independent"),
      "organizations/acme": organization("acme", "tenant", { state: "Maharashtra" }),
      "profiles/worker1": profile("worker1", "org_employee", "acme"),
      "profiles/worker2": profile("worker2", "org_employee", "acme"),
      "profiles/solo": profile("solo", "individual", "independent-org", { state: "Delhi" }),
      "training_requests/training": {
        id: "training",
        title: "Request: Course",
        status: "scheduled",
        employee_ids: ["worker1", "worker2", "solo"],
        created_at: NOW,
      },
      "training_participant_payments/w1": payment("w1", "worker1", "acme", { payment_status: "submitted" }),
      "training_participant_payments/w2": payment("w2", "worker2", "acme", { payment_status: "submitted" }),
      "training_participant_payments/s": payment("s", "solo", "independent-org", {
        payment_status: "submitted",
        payment_reference: "UTR-SOLO",
      }),
    });
  });

  it("the learner's own proof submission is accepted", async () => {
    const uid = await signInAs("individual", "independent-org");
    const mine = payment("mine", uid, "independent-org");
    await seed(env, { "training_participant_payments/mine": mine });
    await submitPaymentProof({
      payments: [mine as unknown as TrainingParticipantPayment],
      uploaderId: uid,
      reference: "UTR-1",
      method: "upi",
      paidOn: "2026-01-05",
      file: null,
    });
    expect(await paymentRow("mine")).toMatchObject({
      payment_status: "submitted",
      payment_reference: "UTR-1",
      amount_cents: 500_000,
    });
  });

  it("gives each payer one numbered invoice with the right GST", async () => {
    const staff = await signInAs("employee", "platform-org");
    const org = await verifyPayerGroup(await loadPayerGroup("training", "worker1"), staff);
    expect(org.invoice?.invoice).toMatchObject({
      sequence_number: 1,
      org_id: "acme",
      taxable_cents: 1_000_000,
      igst_cents: 180_000,
      amount_cents: 1_180_000,
      status: "paid",
    });
    expect((await paymentRow("w2")).payment_status).toBe("paid");
    expect((await paymentRow("s")).payment_status).toBe("submitted");

    const solo = await verifyPayerGroup(await loadPayerGroup("training", "solo"), staff);
    expect(solo.invoice?.invoice).toMatchObject({
      sequence_number: 2,
      user_id: "solo",
      cgst_cents: 45_000,
      sgst_cents: 45_000,
      amount_cents: 590_000,
      payment_reference: "UTR-SOLO",
    });
  });

  it("pressing twice, or two payers at once, never repeats an invoice or number", async () => {
    const staff = await signInAs("employee", "platform-org");
    const [org, solo] = await Promise.all([
      loadPayerGroup("training", "worker1"),
      loadPayerGroup("training", "solo"),
    ]);
    // One that loses the race may be refused; it must then work when pressed
    // again, as the message on screen says.
    const verify = (group: typeof org) => verifyPayerGroup(group, staff);
    await Promise.allSettled([verify(org), verify(org), verify(solo)]);
    const invoices = [await verify(org), await verify(org), await verify(solo)].map(
      (r) => r.invoice!.invoice,
    );
    expect(invoices[0].id).toBe(invoices[1].id);
    expect(new Set(invoices.map((i) => i.invoice_number)).size).toBe(2);
    const counters = await getDoc(doc(firestore, "counters", `invoice_${invoices[0].financial_year}`));
    expect(counters.data()?.last_number).toBe(2);
  });

  it("nothing is marked paid while the GST settings are incomplete", async () => {
    await seed(env, {
      "organizations/platform-org": organization("platform-org", "platform", { state: "Delhi" }),
    });
    const staff = await signInAs("employee", "platform-org");
    const group = await loadPayerGroup("training", "solo");
    await expect(verifyPayerGroup(group, staff)).rejects.toThrow(/GSTIN/);
    expect((await paymentRow("s")).payment_status).toBe("submitted");
  });

  it("a voided invoice is replaced by one with a new number", async () => {
    const staff = await signInAs("employee", "platform-org");
    const first = await verifyPayerGroup(await loadPayerGroup("training", "solo"), staff);
    await voidInvoice({
      invoice: first.invoice!.invoice as Invoice,
      reason: "Wrong address",
      actorId: staff,
      reopenPayments: true,
    });
    expect((await paymentRow("s")).payment_status).toBe("submitted");
    const second = await verifyPayerGroup(await loadPayerGroup("training", "solo"), staff);
    expect(second.invoice?.created).toBe(true);
    expect(second.invoice?.invoice.sequence_number).toBe(2);
  });
});

describe("evaluation list", () => {
  it("opening it twice at once adds each trainee once, without an error", async () => {
    await env.clearFirestore();
    await signInAs("employee", "platform-org");
    const add = () =>
      firebaseClient.from("trainee_evaluations").upsert(
        [1, 2, 3].map((n) => ({
          id: `training_u${n}`,
          training_request_id: "training",
          user_id: `u${n}`,
          status: "pending_send",
        })),
        { onConflict: "id", ignoreDuplicates: true },
      );
    const results = await Promise.all([add(), add(), add()]);
    expect(results.map((r) => r.error)).toEqual([null, null, null]);
    const { data } = await firebaseClient.from("trainee_evaluations").select("id");
    expect(data).toHaveLength(3);
  });
});

describe("certificate check", () => {
  it("answers only while the certificate is released", async () => {
    await env.clearFirestore();
    await signInAs("employee", "platform-org");
    const id = crypto.randomUUID();
    await saveCertificateVerification({
      id,
      trainee_name: "Test learner",
      organization_name: null,
      programme_title: "Course",
      training_code: "TRN-1",
      training_date: null,
      passed: true,
      first_issued_at: NOW,
      issued_at: NOW,
    });
    await signOut(firebaseAuth);
    expect(await loadCertificateVerification(id)).toBeNull();

    const certificate = { id, user_id: "learner", title: "Course", issued_at: NOW, created_at: NOW };
    await signInAs("employee", "platform-org");
    await setDoc(doc(firestore, "certificates", id), certificate);
    await signOut(firebaseAuth);
    expect(await loadCertificateVerification(id)).toMatchObject({ trainee_name: "Test learner" });
    // A code typed in capitals is the same certificate.
    expect(await loadCertificateVerification(id.toUpperCase())).not.toBeNull();
    expect(await loadCertificateVerification("not-a-code")).toBeNull();

    await signInAs("employee", "platform-org");
    await deleteDoc(doc(firestore, "certificates", id));
    await signOut(firebaseAuth);
    expect(await loadCertificateVerification(id)).toBeNull();
  });
});
