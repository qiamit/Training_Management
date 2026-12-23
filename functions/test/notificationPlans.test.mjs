import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const {
  plansForEvaluation,
  plansForNewEnquiry,
  plansForPayment,
  plansForTrainingRequest,
} = require("../lib/lib/notificationPlans.js");

const request = (extra = {}) => ({
  title: "Request: ISO 17025",
  status: "pending",
  requested_by: "admin",
  trainer_id: null,
  training_date: null,
  ...extra,
});
const kinds = (plans) => plans.map((p) => p.kind);

test("a website enquiry goes to the office only", () => {
  const [plan] = plansForNewEnquiry("e1", { name: "Asha", organization: "Acme Lab" });
  assert.deepEqual(plan.audience, { to: "office" });
  assert.equal(plan.title, "New website enquiry: Asha, Acme Lab");
});

test("a new request tells the office, an edit of it does not", () => {
  const [plan] = plansForTrainingRequest("r", null, request(), "ev");
  assert.equal(plan.audience.to, "office");
  assert.equal(plan.title, "New training request: ISO 17025");
  const edited = request({ message: "Please hurry" });
  assert.deepEqual(plansForTrainingRequest("r", request(), edited, "ev"), []);
});

test("the requester hears about approval and rejection, in their own portal", () => {
  const [ok] = plansForTrainingRequest("r", request(), request({ status: "approved" }), "ev");
  assert.equal(ok.audience.id, "admin");
  assert.equal(ok.link("org_admin"), "/dashboard/organization/training-plan");
  assert.equal(ok.link("org_employee"), "/dashboard/individual/training-plan");
  const no = plansForTrainingRequest("r", request(), request({ status: "rejected" }), "ev");
  assert.deepEqual(kinds(no), ["request_rejected"]);
});

test("the trainer hears only once the training is scheduled", () => {
  const hold = request({ status: "hold", trainer_id: "t1", training_date: "2026-12-28" });
  assert.deepEqual(plansForTrainingRequest("r", request({ status: "approved" }), hold, "ev"), []);

  const scheduled = { ...hold, status: "scheduled" };
  const plans = plansForTrainingRequest("r", hold, scheduled, "ev");
  assert.deepEqual(kinds(plans), ["training_scheduled", "trainer_assigned"]);
  assert.equal(plans[1].audience.id, "t1");
  assert.equal(plans[1].body, "The training is on 28 Dec 2026.");

  const sent = { ...scheduled, invitation_sent_at: "2026-12-24" };
  assert.deepEqual(plansForTrainingRequest("r", scheduled, sent, "ev"), []);

  const moved = plansForTrainingRequest("r", scheduled, { ...scheduled, training_date: "2026-12-30" }, "ev");
  assert.deepEqual(moved.map((p) => p.title), [
    "Training date changed: ISO 17025",
    "Training date changed: ISO 17025",
  ]);
  const swapped = plansForTrainingRequest("r", scheduled, { ...scheduled, trainer_id: "t2" }, "ev");
  assert.deepEqual(swapped.map((p) => p.audience.id), ["t2"]);
});

test("one payment for many learners is one notification, without amounts", () => {
  const row = (user_id, payment_status) => ({
    training_request_id: "r",
    user_id,
    payment_status,
    amount_cents: 500000,
    proof_submitted_by: "admin",
    proof_submitted_at: "2026-12-23T06:00:00.000Z",
    verified_at: "2026-12-23T07:00:00.000Z",
  });
  const plansFor = (status) =>
    ["w1", "w2"].flatMap((id) => plansForPayment(row(id, "link_sent"), row(id, status), request()));
  for (const [status, to] of [["submitted", "office"], ["paid", "payer"]]) {
    const plans = plansFor(status);
    assert.equal(new Set(plans.map((p) => p.key)).size, 1);
    assert.equal(plans[0].audience.to, to);
    assert.ok(plans[0].kind.startsWith("payment"));
    assert.ok(!JSON.stringify(plans).includes("5000"));
  }
  assert.deepEqual(plansForPayment(row("w1", "paid"), row("w1", "paid"), request()), []);
  assert.deepEqual(plansForPayment(null, row("w1", "pending"), request()), []);
});

test("answers go to the trainer, or the office when there is none", () => {
  const plan = (training, status) =>
    plansForEvaluation("e", { status: "in_progress" }, { status, user_id: "l" }, training, "Asha", "ev")[0];
  assert.equal(plan(request({ trainer_id: "t1" }), "submitted").audience.id, "t1");
  assert.equal(plan(request(), "submitted").audience.to, "office");
  assert.equal(plan(request(), "evaluated").audience.id, "l");
  assert.equal(plan(request(), "in_progress"), undefined);
});
