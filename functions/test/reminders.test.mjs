import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { dueReminders, istDay, stepAfter, stepBefore } = require("../lib/lib/reminders.js");

const byId = (...rows) => new Map(rows.map((row) => [row.id, row]));
const person = (id, role, org_id, extra = {}) => ({
  id, role, org_id, is_active: true, approval_status: "approved", ...extra,
});

/** 9 AM in India on the given day. */
const at = (day) => new Date(`${day}T09:00:00+05:30`);

function data(extra = {}) {
  const admin = person("admin", "org_admin", "acme");
  return {
    requests: byId({
      id: "t", status: "scheduled", programme_id: "p", session_id: "s",
      training_date: "2026-12-26", employee_ids: ["admin", "worker", "solo"],
    }),
    sessions: byId({ id: "s", status: "scheduled", starts_at: "2026-12-26T04:30:00.000Z" }),
    programmes: byId({ id: "p", title: "ISO 9001" }),
    profiles: byId(
      admin,
      person("worker", "org_employee", "acme"),
      person("worker2", "org_employee", "acme"),
      person("solo", "individual", "ind"),
      person("solo2", "individual", "ind"),
    ),
    organizations: byId({ id: "acme", type: "tenant" }, { id: "ind", type: "independent" }),
    orgAdmins: new Map([["acme", [admin]]]),
    dropped: new Set(),
    payments: [],
    evaluations: [],
    ...extra,
  };
}
const request = (extra) => ({ requests: byId({ ...data().requests.get("t"), ...extra }) });

test("steps are due on their day and at most two days late", () => {
  const after = (d) => stepAfter([3, 7, 14], d);
  assert.deepEqual([0, 2, 3, 5, 6, 7, 9, 10, 14, 16, 17, 90].map(after),
    [null, null, 3, 3, null, 7, 7, null, 14, 14, null, null]);
  const before = (d) => stepBefore([3, 1], d);
  assert.deepEqual([4, 3, 2, 1, 0, -1].map(before), [null, 3, 3, 1, 1, null]);
});

test("days are counted in India time", () => {
  assert.equal(istDay("2026-12-22T20:00:00.000Z"), "2026-12-23");
  assert.equal(istDay("2026-12-22"), "2026-12-22");
  assert.equal(istDay("soon"), null);
  assert.equal(istDay(null), null);
});

test("learners are reminded three days and one day before, with the time", () => {
  assert.equal(dueReminders(data(), at("2026-12-22")).length, 0);
  const three = dueReminders(data(), at("2026-12-23"));
  assert.deepEqual(three.map((r) => [r.userId, r.link]), [
    ["admin", "/dashboard/organization/ongoing-trainings"],
    ["worker", "/dashboard/individual/assigned-trainings"],
    ["solo", "/dashboard/individual/assigned-trainings"],
  ]);
  assert.equal(three[0].title, "Training in 3 days: ISO 9001");
  assert.match(three[0].body, /26 Dec 2026 at 10:00/);
  const one = dueReminders(data(), at("2026-12-25"));
  assert.equal(one[0].title, "Training tomorrow: ISO 9001");
  assert.notEqual(one[0].key, three[0].key);
});

test("a missed day keeps the same key, so it is not sent twice", () => {
  assert.equal(
    dueReminders(data(), at("2026-12-24"))[0].key,
    dueReminders(data(), at("2026-12-23"))[0].key,
  );
});

test("a training that moved is announced for its new day, without the old time", () => {
  const moved = data(request({ training_date: "2026-12-30" }));
  assert.equal(dueReminders(moved, at("2026-12-25")).length, 0);
  const [first] = dueReminders(moved, at("2026-12-27"));
  assert.match(first.body, /30 Dec 2026\./);
});

test("no training reminder once it is off, started or the learner has left", () => {
  const day = at("2026-12-25");
  for (const status of ["hold", "cancelled", "completed", "approved"]) {
    assert.equal(dueReminders(data(request({ status })), day).length, 0, status);
  }
  assert.equal(dueReminders(data(), new Date("2026-12-26T05:00:00Z")).length, 0);
  assert.equal(dueReminders(data({ dropped: new Set(["s_solo"]) }), day).length, 2);
  const people = data();
  people.profiles.get("solo").is_active = false;
  people.profiles.delete("worker");
  assert.deepEqual(dueReminders(people, day).map((r) => r.userId), ["admin"]);
});

const pay = (user_id, extra = {}) => ({
  id: `pay-${user_id}`, training_request_id: "t", user_id, amount_cents: 500000,
  payment_status: "link_sent", payment_link_sent_at: "2026-12-01T06:00:00.000Z", ...extra,
});

test("an organization gets one payment reminder, individuals one each", () => {
  const due = dueReminders(
    data({ payments: ["worker", "worker2", "solo", "solo2"].map((id) => pay(id)) }),
    at("2026-12-08"),
  );
  assert.deepEqual(due.map((r) => [r.userId, r.link]), [
    ["admin", "/dashboard/organization/training-payment?training=t&pay=1"],
    ["solo", "/dashboard/individual/training-payment?training=t&pay=1"],
    ["solo2", "/dashboard/individual/training-payment?training=t&pay=1"],
  ]);
  assert.equal(new Set(due.map((r) => r.key)).size, 3);
});

test("payments that are settled, free, cancelled or old are left alone", () => {
  const count = (payments, day = "2026-12-04", extra = {}) =>
    dueReminders(data({ payments, ...extra }), at(day)).length;
  assert.equal(count([pay("solo")]), 1);
  for (const payment_status of ["pending", "submitted", "paid", "waived"]) {
    assert.equal(count([pay("solo", { payment_status })]), 0, payment_status);
  }
  assert.equal(count([pay("solo", { amount_cents: 0 })]), 0);
  assert.equal(count([pay("solo", { payment_link_sent_at: null })]), 0);
  assert.equal(count([pay("solo")], "2026-12-20"), 0);
  assert.equal(count([pay("solo")], "2026-12-04", request({ status: "cancelled" })), 0);
  assert.equal(count([pay("solo")], "2026-12-04", request({ status: "completed" })), 1);
});

test("a rejected proof is asked for again, not described as unpaid", () => {
  const [r] = dueReminders(
    data({ payments: [pay("solo", { rejection_reason: "Unreadable" })] }), at("2026-12-04"));
  assert.match(r.body, /could not be verified/);
});

test("an unfinished test is reminded once, a submitted one never", () => {
  const paper = (status, id = "e") => ({
    id, status, training_request_id: "t", user_id: "admin",
    link_sent_at: "2026-12-01T06:00:00.000Z",
  });
  const due = (evaluations) => dueReminders(data({ evaluations }), at("2026-12-06"));
  const [r, ...rest] = due([paper("link_sent"), paper("in_progress", "e2")]);
  assert.equal(rest.length, 0);
  assert.equal(r.link, "/dashboard/organization/evaluations");
  for (const status of ["pending_send", "submitted", "evaluated"]) {
    assert.equal(due([paper(status)]).length, 0, status);
  }
});

test("the daily run is at 9 AM India time and has the email secrets", () => {
  const { sendReminders } = require("../lib/index.js");
  const { scheduleTrigger, secretEnvironmentVariables } = sendReminders.__endpoint;
  assert.equal(scheduleTrigger.schedule, "0 9 * * *");
  assert.equal(scheduleTrigger.timeZone, "Asia/Kolkata");
  assert.ok(secretEnvironmentVariables.some((s) => s.key === "RESEND_API_KEY"));
});
