import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { getBytes, listAll, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { NOW, organization, payment, profile, seed, startRules } from "./setup";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await startRules();
});
afterAll(() => env.cleanup());

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true })
    .firestore() as unknown as Firestore;
const visitor = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
const filesOf = (uid: string) =>
  env.authenticatedContext(uid, { email: `${uid}@example.test` }).storage();

const proof = {
  payment_status: "submitted",
  payment_reference: "UTR123",
  payment_method: "upi",
  paid_on: "2026-12-23",
  proof_submitted_at: NOW,
};

const evaluation = {
  id: "eval",
  training_request_id: "training",
  user_id: "learner",
  status: "link_sent",
  questions: [{ id: "q-1", text: "Q?", type: "text", marks: 5 }],
  created_at: NOW,
};

const certificate = (id: string) => ({
  id,
  user_id: "learner",
  title: "Certificate",
  issued_at: NOW,
  created_at: NOW,
});

const verification = (id: string) => ({
  id,
  trainee_name: "Test learner",
  programme_title: "Course",
  passed: true,
  first_issued_at: NOW,
  issued_at: NOW,
});

const invoice = (id: string, sequence: number, extra = {}) => ({
  id,
  invoice_number: `QI/26-27/${String(sequence).padStart(4, "0")}`,
  financial_year: "2026-27",
  sequence_number: sequence,
  user_id: "learner",
  org_id: null,
  currency: "INR",
  status: "paid",
  gst_applicable: true,
  taxable_cents: 500_000,
  cgst_cents: 45_000,
  sgst_cents: 45_000,
  igst_cents: 0,
  tax_total_cents: 90_000,
  amount_cents: 590_000,
  created_at: NOW,
  ...extra,
});

const attendance = (userId: string, markedBy: string) => ({
  id: `training_2026-12-23_${userId}`,
  training_request_id: "training",
  user_id: userId,
  attendance_date: "2026-12-23",
  status: "present",
  learner_name: "Test learner",
  marked_by: markedBy,
  marked_by_name: "Test marker",
  marked_at: NOW,
  created_at: NOW,
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, {
    "organizations/platform-org": organization("platform-org", "platform"),
    "organizations/independent-org": organization("independent-org", "independent"),
    "organizations/acme": organization("acme", "tenant"),
    "organizations/zeta": organization("zeta", "tenant"),
    "profiles/super": profile("super", "super_admin", "platform-org"),
    "profiles/staff": profile("staff", "employee", "platform-org"),
    "profiles/trainer": profile("trainer", "trainer", "platform-org"),
    "profiles/trainer2": profile("trainer2", "trainer", "platform-org"),
    "profiles/newstaff": profile("newstaff", "employee", "platform-org", {
      approval_status: "pending",
    }),
    "profiles/learner": profile("learner", "individual", "independent-org"),
    "profiles/learner2": profile("learner2", "individual", "independent-org"),
    "profiles/boss": profile("boss", "org_admin", "acme"),
    "profiles/worker": profile("worker", "org_employee", "acme"),
    "profiles/rival": profile("rival", "org_admin", "zeta"),
    "training_requests/training": {
      id: "training",
      training_code: "TRN-1",
      title: "Request: Course",
      status: "scheduled",
      org_id: "acme",
      requested_by: "boss",
      trainer_id: "trainer",
      employee_ids: ["learner", "worker"],
      created_at: NOW,
    },
  });
});

describe("accounts", () => {
  it("nobody can promote themselves", async () => {
    await assertFails(updateDoc(doc(as("learner"), "profiles/learner"), { role: "super_admin" }));
    await assertFails(updateDoc(doc(as("boss"), "profiles/boss"), { org_id: "zeta" }));
    await assertFails(
      updateDoc(doc(as("newstaff"), "profiles/newstaff"), { approval_status: "approved" }),
    );
  });

  it("staff awaiting approval see no learner data", async () => {
    await assertFails(getDoc(doc(as("newstaff"), "training_requests/training")));
    await assertFails(getDocs(collection(as("newstaff"), "profiles")));
  });

  it("visitors read nothing private", async () => {
    for (const path of ["profiles", "training_requests", "invoices", "certificates", "enquiries"]) {
      await assertFails(getDocs(collection(visitor(), path)));
    }
  });
});

describe("payments", () => {
  beforeEach(() =>
    seed(env, {
      "training_participant_payments/solo": payment("solo", "learner", "independent-org"),
      "training_participant_payments/org": payment("org", "worker", "acme"),
    }),
  );
  const row = (uid: string, id: string) => doc(as(uid), `training_participant_payments/${id}`);

  it("a payer can only submit proof", async () => {
    await assertFails(updateDoc(row("learner", "solo"), { payment_status: "paid" }));
    await assertFails(updateDoc(row("learner", "solo"), { amount_cents: 1 }));
    await assertFails(
      updateDoc(row("learner", "solo"), { ...proof, proof_submitted_by: "learner", amount_cents: 1 }),
    );
    await assertSucceeds(
      updateDoc(row("learner", "solo"), { ...proof, proof_submitted_by: "learner" }),
    );
    await assertFails(updateDoc(row("learner", "solo"), { payment_status: "paid" }));
  });

  it("the organization's admin pays for its employees, nobody else", async () => {
    for (const uid of ["worker", "rival", "learner"]) {
      await assertFails(updateDoc(row(uid, "org"), { ...proof, proof_submitted_by: uid }));
    }
    await assertSucceeds(updateDoc(row("boss", "org"), { ...proof, proof_submitted_by: "boss" }));
  });

  it("other payers cannot see them, staff can confirm them", async () => {
    await assertFails(getDoc(row("learner2", "solo")));
    await assertFails(getDoc(row("rival", "org")));
    await assertSucceeds(
      updateDoc(row("staff", "solo"), {
        payment_status: "paid",
        verified_by: "staff",
        verified_at: NOW,
      }),
    );
  });
});

describe("invoices", () => {
  const issue = (uid: string, sequence: number, extra = {}, counter = sequence) => {
    const db = as(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, "counters/invoice_2026-27"), {
      id: "invoice_2026-27",
      financial_year: "2026-27",
      last_number: counter,
    });
    batch.set(doc(db, `invoices/inv${sequence}`), invoice(`inv${sequence}`, sequence, extra));
    return batch.commit();
  };

  it("numbers go up by exactly one", async () => {
    await assertFails(issue("staff", 2));
    await assertSucceeds(issue("staff", 1));
    await assertFails(issue("staff", 3));
    await assertFails(setDoc(doc(as("staff"), "invoices/copy"), invoice("copy", 1)));
    await assertSucceeds(issue("staff", 2));
  });

  it("the tax must add up, and only staff issue them", async () => {
    await assertFails(issue("staff", 1, { amount_cents: 500_000 }));
    await assertFails(issue("staff", 1, { sgst_cents: 0, tax_total_cents: 45_000, amount_cents: 545_000 }));
    await assertFails(issue("learner", 1));
    await assertSucceeds(issue("staff", 1));
  });

  it("an issued invoice can be voided but not changed, deleted or revived", async () => {
    await issue("staff", 1);
    const ref = doc(as("staff"), "invoices/inv1");
    await assertFails(updateDoc(ref, { amount_cents: 1 }));
    await assertFails(updateDoc(ref, { invoice_number: "QI/26-27/0009" }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(
      updateDoc(ref, { status: "void", voided_at: NOW, voided_by: "staff", void_reason: "Wrong" }),
    );
    await assertFails(updateDoc(ref, { status: "paid" }));
  });

  it("a payer sees only their own", async () => {
    await issue("staff", 1);
    await assertSucceeds(getDoc(doc(as("learner"), "invoices/inv1")));
    await assertFails(getDoc(doc(as("learner2"), "invoices/inv1")));
    await assertFails(getDoc(doc(as("boss"), "invoices/inv1")));
  });
});

describe("tests and certificates", () => {
  beforeEach(() =>
    seed(env, {
      "trainee_evaluations/eval": evaluation,
      "trainee_evaluation_keys/eval": {
        id: "eval",
        training_request_id: "training",
        answer_keys: { "q-1": 0 },
      },
      "certificate_holds/held": certificate("held"),
      "certificate_verifications/held": verification("held"),
      "certificates/released": certificate("released"),
      "certificate_verifications/released": verification("released"),
    }),
  );

  it("a learner answers but cannot see the key or grade themselves", async () => {
    const ref = doc(as("learner"), "trainee_evaluations/eval");
    await assertFails(getDoc(doc(as("learner"), "trainee_evaluation_keys/eval")));
    await assertFails(updateDoc(ref, { passed: true, score: 5 }));
    await assertFails(updateDoc(ref, { status: "evaluated" }));
    await assertSucceeds(
      updateDoc(ref, {
        answers: [{ questionId: "q-1", answer: "A" }],
        status: "submitted",
        submitted_at: NOW,
      }),
    );
  });

  it("a certificate on hold is hidden from the learner and the check page", async () => {
    await assertFails(getDoc(doc(as("learner"), "certificate_holds/held")));
    await assertFails(getDoc(doc(visitor(), "certificate_verifications/held")));
  });

  it("anyone can check a released one by its id, but not list them", async () => {
    await assertSucceeds(getDoc(doc(visitor(), "certificate_verifications/released")));
    await assertFails(getDoc(doc(visitor(), "certificate_verifications/unknown")));
    await assertFails(getDocs(collection(visitor(), "certificate_verifications")));
    await assertFails(getDoc(doc(visitor(), "certificates/released")));
  });

  it("only staff issue them, and nothing private goes on the check page", async () => {
    await assertFails(setDoc(doc(as("learner"), "certificates/mine"), certificate("mine")));
    await assertFails(
      setDoc(doc(as("learner"), "certificate_verifications/mine"), verification("mine")),
    );
    await assertSucceeds(
      setDoc(doc(as("staff"), "certificate_verifications/new"), verification("new")),
    );
    await assertFails(
      setDoc(doc(as("staff"), "certificate_verifications/new"), {
        ...verification("new"),
        email: "learner@example.test",
      }),
    );
  });
});

describe("attendance", () => {
  const mark = (uid: string, learner = "learner", markedBy = uid) =>
    setDoc(
      doc(as(uid), `training_attendance/training_2026-12-23_${learner}`),
      attendance(learner, markedBy),
    );

  it("is marked by the training's own trainer or the office", async () => {
    await assertSucceeds(mark("trainer"));
    await assertSucceeds(mark("staff"));
    await assertFails(mark("trainer2"));
    await assertFails(mark("learner"));
  });

  it("names the real marker and only people on the training", async () => {
    await assertFails(mark("trainer", "learner", "staff"));
    await assertFails(mark("trainer", "learner2"));
  });
});

describe("website enquiries", () => {
  beforeEach(() =>
    seed(env, { "enquiries/one": { id: "one", name: "Visitor", status: "new", created_at: NOW } }),
  );

  it("are for the office only, not trainers", async () => {
    await assertSucceeds(getDocs(collection(as("staff"), "enquiries")));
    await assertFails(getDocs(collection(as("trainer"), "enquiries")));
    await assertFails(getDocs(collection(as("learner"), "enquiries")));
  });

  it("can be marked handled but not written or rewritten by the app", async () => {
    await assertFails(setDoc(doc(visitor(), "enquiries/two"), { id: "two", name: "Spam" }));
    await assertFails(updateDoc(doc(as("staff"), "enquiries/one"), { name: "Changed" }));
    await assertSucceeds(
      updateDoc(doc(as("staff"), "enquiries/one"), {
        status: "contacted",
        handled_by: "staff",
        updated_at: NOW,
      }),
    );
  });
});

describe("notifications", () => {
  const notice = (id: string, userId: string) => ({
    id,
    user_id: userId,
    title: "Payment request",
    body: "Please pay",
    kind: "payment_link",
    metadata: {},
    read_at: null,
    created_at: NOW,
  });
  const mine = (uid: string, of = uid) =>
    getDocs(query(collection(as(uid), "app_notifications"), where("user_id", "==", of)));

  beforeEach(() => seed(env, { "app_notifications/one": notice("one", "learner") }));

  it("are read by their owner and the office, not by trainers or others", async () => {
    await assertSucceeds(mine("learner"));
    await assertSucceeds(mine("trainer"));
    await assertSucceeds(mine("staff", "learner"));
    await assertFails(mine("trainer", "learner"));
    await assertFails(mine("learner2", "learner"));
  });

  it("can be marked as read by their owner but not rewritten", async () => {
    const one = (uid: string) => doc(as(uid), "app_notifications/one");
    await assertSucceeds(updateDoc(one("learner"), { read_at: NOW, updated_at: NOW }));
    await assertFails(updateDoc(one("learner"), { title: "Changed" }));
    await assertFails(updateDoc(one("trainer"), { read_at: NOW }));
  });

  it("can still be sent by a trainer, not by a learner to someone else", async () => {
    await assertSucceeds(
      setDoc(doc(as("trainer"), "app_notifications/two"), notice("two", "learner")),
    );
    await assertFails(
      setDoc(doc(as("learner2"), "app_notifications/three"), notice("three", "learner")),
    );
  });
});

describe("study material", () => {
  const asset = (category: string, shared: boolean) => ({
    id: "asset",
    programme_id: "course",
    category,
    source_type: "file",
    file_name: "File.pdf",
    shared_with_learners: shared,
    created_at: NOW,
  });
  const save = (category: string, shared: boolean) =>
    setDoc(doc(as("staff"), "programme_training_assets/asset"), asset(category, shared));

  it("question papers and answer sheets can never be shared", async () => {
    await assertSucceeds(save("matter_files", true));
    await assertFails(save("question_paper", true));
    await assertFails(save("answer_sheet", true));
    await assertSucceeds(save("question_paper", false));
  });

  it("learners never read the files' records directly", async () => {
    await save("matter_files", true);
    await assertFails(getDoc(doc(as("learner"), "programme_training_assets/asset")));
  });
});

describe("a request without a programme", () => {
  it("staff can link one, the requester cannot once it is accepted", async () => {
    await assertFails(
      updateDoc(doc(as("boss"), "training_requests/training"), { programme_id: "course" }),
    );
    await assertSucceeds(
      updateDoc(doc(as("staff"), "training_requests/training"), { programme_id: "course" }),
    );
  });

  it("learners find their own trainings but not everyone's", async () => {
    const all = collection(as("learner"), "training_requests");
    await assertSucceeds(getDocs(query(all, where("employee_ids", "array-contains", "learner"))));
    await assertFails(getDocs(all));
  });
});

describe("files", () => {
  const pdf = { contentType: "application/pdf" };
  const bytes = new Uint8Array([1, 2, 3]);

  beforeEach(async () => {
    await env.clearStorage();
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const path of [
        "training-assets/course/paper.pdf",
        "certificates/learner/cert.pdf",
        "payment-proofs/learner/proof.pdf",
      ]) {
        await uploadBytes(ref(ctx.storage(), path), bytes, pdf);
      }
    });
  });

  it("question papers open only for staff", async () => {
    await assertSucceeds(getBytes(ref(filesOf("staff"), "training-assets/course/paper.pdf")));
    await assertFails(getBytes(ref(filesOf("learner"), "training-assets/course/paper.pdf")));
  });

  it("a learner opens their certificate by path but cannot list the folder", async () => {
    await assertSucceeds(getBytes(ref(filesOf("learner"), "certificates/learner/cert.pdf")));
    await assertFails(listAll(ref(filesOf("learner"), "certificates/learner")));
    await assertFails(getBytes(ref(filesOf("learner2"), "certificates/learner/cert.pdf")));
    await assertFails(uploadBytes(ref(filesOf("learner"), "certificates/learner/fake.pdf"), bytes, pdf));
  });

  it("a payment proof cannot be replaced or seen by others", async () => {
    await assertFails(uploadBytes(ref(filesOf("learner"), "payment-proofs/learner/proof.pdf"), bytes, pdf));
    await assertFails(getBytes(ref(filesOf("learner2"), "payment-proofs/learner/proof.pdf")));
    await assertSucceeds(getBytes(ref(filesOf("staff"), "payment-proofs/learner/proof.pdf")));
    await assertSucceeds(uploadBytes(ref(filesOf("learner"), "payment-proofs/learner/second.pdf"), bytes, pdf));
  });
});
