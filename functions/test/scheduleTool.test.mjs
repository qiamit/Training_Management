import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { TOOLS } = createRequire(import.meta.url)("../lib/mcp/tools.js");
const tool = TOOLS.find((t) => t.name === "assign_trainer_and_date");

async function assign(sessionId) {
  const id = "11111111-1111-4111-8111-111111111111";
  const db = {
    [`training_requests/${id}`]: { status: "scheduled", session_id: sessionId },
    "profiles/trainer": { role: "trainer", is_active: true, approval_status: "approved" },
    "training_sessions/session-1": { trainer_id: "old", starts_at: "2026-12-26T04:30:00.000Z" },
  };
  const data = {
    now: () => "2026-12-23T06:00:00.000Z",
    get: async (c, key) => db[`${c}/${key}`] ?? null,
    update: async (c, key, patch) => {
      const before = db[`${c}/${key}`];
      db[`${c}/${key}`] = { ...before, ...(typeof patch === "function" ? patch(before) : patch) };
      return before;
    },
  };
  await tool.handler({ data }, { request_id: id, trainer_id: "trainer", training_date: "2027-01-02" });
  return { request: db[`training_requests/${id}`], session: db["training_sessions/session-1"] };
}

test("a new date and trainer also reach the session learners see", async () => {
  const { request, session } = await assign("session-1");
  assert.equal(request.training_date, "2027-01-02");
  assert.equal(session.starts_at, "2027-01-02T04:30:00.000Z");
  assert.equal(session.trainer_id, "trainer");
});

test("a request without a session is still scheduled", async () => {
  const { request, session } = await assign(null);
  assert.equal(request.training_date, "2027-01-02");
  assert.equal(session.trainer_id, "old");
});
