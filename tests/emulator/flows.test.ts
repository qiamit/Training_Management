import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import { fetchPage, sumRows, type PagedSource } from "@/lib/firebase/paging";
import type { Invoice, TrainingParticipantPayment } from "@/lib/firebase/types";
import { voidInvoice } from "@/lib/invoices/training-payment-invoice";
import { findPeople } from "@/lib/people-search";
import { linkOlderSessions } from "@/lib/trainings/link-sessions";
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
    const verify = (group: typeof org) => verifyPayerGroup(group, staff);
    // The second press of the same payment may be refused, and then finds the
    // first one's invoice.
    await Promise.allSettled([verify(org), verify(org), verify(solo)]);
    const invoices = [await verify(org), await verify(org), await verify(solo)].map(
      (r) => r.invoice!.invoice,
    );
    expect(invoices[0].id).toBe(invoices[1].id);
    expect(new Set(invoices.map((i) => i.invoice_number)).size).toBe(2);
    const counters = await getDoc(doc(firestore, "counters", `invoice_${invoices[0].financial_year}`));
    expect(counters.data()?.last_number).toBe(2);
  });

  it("several payments verified at the same moment each get their own number", async () => {
    const payers = ["a", "b", "c", "d", "e"];
    await seed(
      env,
      Object.fromEntries(
        payers.flatMap((id) => [
          [`profiles/${id}`, profile(id, "individual", "independent-org", { state: "Delhi" })],
          [
            `training_participant_payments/${id}`,
            payment(id, id, "independent-org", { payment_status: "submitted" }),
          ],
        ]),
      ),
    );
    const staff = await signInAs("employee", "platform-org");
    const groups = await Promise.all(payers.map((id) => loadPayerGroup("training", id)));
    const results = await Promise.all(groups.map((group) => verifyPayerGroup(group, staff)));
    const numbers = results.map((r) => r.invoice!.invoice.sequence_number).sort();
    expect(numbers).toEqual([1, 2, 3, 4, 5]);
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

describe("long lists", () => {
  const code = (i: number) => `TRN-${String(i).padStart(3, "0")}`;
  const ids = Array.from({ length: 65 }, (_, i) => `t${i}`);

  beforeEach(async () => {
    await env.clearFirestore();
    await seed(
      env,
      Object.fromEntries(
        ids.map((id, i) => [
          `training_requests/${id}`,
          {
            id,
            title: `Training ${i}`,
            training_code: code(i),
            status: i % 13 === 0 ? "pending" : "completed",
            requested_by: i === 40 ? "somebody" : "me",
            employee_ids: [],
            created_at: NOW,
            updated_at: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}T06:00:00.000Z`,
          },
        ]),
      ),
    );
  });

  async function walk(source: PagedSource, size: number) {
    const rows: Array<{ id: string; training_code: string; updated_at: string }> = [];
    let page = await fetchPage<(typeof rows)[number]>(source, size);
    for (;;) {
      expect(page.rows.length).toBeLessThanOrEqual(size);
      rows.push(...page.rows);
      if (!page.next) return rows;
      page = await fetchPage(source, size, page.next);
    }
  }

  it("pages show every matching row once, in order", async () => {
    await signInAs("employee", "platform-org");
    const table = "training_requests";
    const where = { status: "completed" };
    const recent = await walk({ table, where, orderBy: "updated_at" }, 20);
    expect(new Set(recent.map((r) => r.id)).size).toBe(60);
    expect(recent).toHaveLength(60);
    const dates = recent.map((r) => r.updated_at);
    expect(dates).toEqual([...dates].sort().reverse());

    const found = await walk(
      { table, where, orderBy: "training_code", ascending: true, prefix: "TRN-01" },
      4,
    );
    // TRN-013 is not completed.
    expect(found.map((r) => r.training_code)).toEqual(
      [10, 11, 12, 14, 15, 16, 17, 18, 19].map(code),
    );
  });

  it("more ids than one query takes are all found", async () => {
    await signInAs("employee", "platform-org");
    const byId = await firebaseClient.from("training_requests").select("id").in("id", ids);
    expect(byId.data).toHaveLength(65);
    const byCode = await firebaseClient
      .from("training_requests")
      .select("id")
      .in("training_code", ids.map((_, i) => code(i)))
      .eq("status", "pending");
    expect(byCode.data).toHaveLength(5);
    const { count } = await firebaseClient
      .from("training_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed")
      .eq("requested_by", "somebody");
    expect(count).toBe(1);
  });

  it("records the reader may not see are left out, not the whole list", async () => {
    const uid = await signInAs("individual", "independent-org");
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const id of ids.slice(0, 3)) {
        await setDoc(
          doc(ctx.firestore(), "training_requests", id),
          { requested_by: uid },
          { merge: true },
        );
      }
    });
    const { data, error } = await firebaseClient
      .from("training_requests")
      .select("id")
      .in("id", ids);
    expect(error).toBeNull();
    expect((data ?? []).map((r) => r.id).sort()).toEqual(["t0", "t1", "t2"]);
  });

  it("adding what is missing leaves existing rows alone", async () => {
    await signInAs("trainer", "platform-org");
    const row = (user: string) => ({
      id: `t1_${user}`,
      training_request_id: "t1",
      user_id: user,
      status: "pending_send",
    });
    await seed(env, {
      "trainee_evaluations/t1_u0": { ...row("u0"), status: "evaluated", score: 9, created_at: NOW },
    });
    const users = Array.from({ length: 45 }, (_, i) => `u${i}`);
    const { error } = await firebaseClient
      .from("trainee_evaluations")
      .upsert(users.map(row), { onConflict: "id", ignoreDuplicates: true });
    expect(error).toBeNull();
    const { data } = await firebaseClient
      .from("trainee_evaluations")
      .select("*")
      .eq("training_request_id", "t1");
    expect(data).toHaveLength(45);
    expect((data ?? []).find((r) => r.user_id === "u0")).toMatchObject({
      status: "evaluated",
      score: 9,
    });
  });
});

describe("office pages with many records", () => {
  beforeEach(() => env.clearFirestore());
  afterEach(() => vi.unstubAllGlobals());

  it("finds people by how their name, email or mobile starts, and by organization", async () => {
    await signInAs("employee", "platform-org");
    await seed(env, {
      "profiles/asha": profile("asha", "individual", null, { full_name: "Asha Verma" }),
      "profiles/ravi": profile("ravi", "org_employee", "lab", {
        full_name: "RAVI KUMAR",
        mobile: "+91 9811112222",
      }),
      "profiles/tara": profile("tara", "trainer", null, { full_name: "Asha Trainer" }),
    });
    const orgs = [{ id: "lab", name: "Shree Lab" }];
    const find = async (term: string) =>
      (await findPeople(term, ["individual", "org_employee"], orgs)).map((p) => p.id);
    expect(await find("asha")).toEqual(["asha"]);
    expect(await find("ravi k")).toEqual(["ravi"]);
    expect(await find("Asha@Example")).toEqual(["asha"]);
    expect(await find("98111 12222")).toEqual(["ravi"]);
    expect(await find("shree")).toEqual(["ravi"]);
    expect(await find("verma")).toEqual([]);
  });

  it("adds up only the matching invoices", async () => {
    await signInAs("employee", "platform-org");
    const invoice = (id: string, status: string, amount_cents: number) => ({
      [`invoices/${id}`]: { id, status, amount_cents, created_at: NOW },
    });
    await seed(env, {
      ...invoice("a", "paid", 5900),
      ...invoice("b", "paid", 100),
      ...invoice("c", "void", 7000),
    });
    const paid = { table: "invoices", where: { status: "paid" } };
    expect(await sumRows(paid, "amount_cents")).toBe(6000);
    // Older invoices have no tax columns.
    expect(await sumRows(paid, "tax_total_cents")).toBe(0);
  });

  it("links older sessions to their training once", async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    });
    await signInAs("employee", "platform-org");
    const session = (id: string, extra = {}) => ({
      [`training_sessions/${id}`]: {
        id,
        title: id,
        programme_id: "p",
        status: "scheduled",
        mode: "online",
        created_at: NOW,
        ...extra,
      },
    });
    await seed(env, {
      ...session("old"),
      ...session("linked", { training_request_id: "other" }),
      ...session("orphan"),
      "training_requests/req": { id: "req", session_id: "old", status: "scheduled" },
    });
    await linkOlderSessions();
    const trainingOf = async (id: string) =>
      (await getDoc(doc(firestore, "training_sessions", id))).data()?.training_request_id;
    expect(await trainingOf("old")).toBe("req");
    expect(await trainingOf("linked")).toBe("other");
    expect(await trainingOf("orphan")).toBeUndefined();
    expect([...stored.values()]).toEqual(["1"]);
  });

  it("tells an open page about a new and a changed record", async () => {
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    await signInAs("employee", "platform-org");
    const request = (id: string, day: string, extra = {}) => ({
      [`training_requests/${id}`]: {
        id,
        status: "pending",
        created_at: `2026-12-${day}`,
        updated_at: `2026-12-${day}`,
        ...extra,
      },
    });
    await seed(env, { ...request("old", "01"), ...request("newer", "02") });
    let refreshes = 0;
    let stop = () => {};
    await new Promise<void>((live) => {
      stop = firebaseClient.subscribeCollections(
        ["training_requests"],
        () => (refreshes += 1),
        (status) => status === "live" && live(),
      );
    });
    // Normally a moment. The emulator rarely sends a damaged message ("larger
    // than max"); Firestore then opens the connection again after 30 to 90 s.
    const RECONNECT_MS = 100_000;
    try {
      await seed(env, request("newest", "03"));
      await vi.waitFor(() => expect(refreshes).toBe(1), RECONNECT_MS);
      await seed(env, request("old", "01", { status: "approved", updated_at: "2026-12-04" }));
      await vi.waitFor(() => expect(refreshes).toBe(2), RECONNECT_MS);
    } finally {
      stop();
    }
  }, 120_000);
});
