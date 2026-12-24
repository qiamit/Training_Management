import { createRequire } from "node:module";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, updateDoc } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { NOW, organization, payment, profile, PROJECT_ID, seed, startRules } from "./setup";

// The built Cloud Function, on the emulator database.
process.env.GCLOUD_PROJECT = PROJECT_ID;
const { runReminders } = createRequire(import.meta.url)(
  "../../functions/lib/handlers/sendReminders.js",
) as {
  runReminders(
    now: Date,
    email: { apiKey: string; from: string } | null,
  ): Promise<{ enabled: boolean; due: number; sent: number }>;
};

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await startRules();
});
afterAll(() => env.cleanup());
afterEach(() => vi.unstubAllGlobals());

const today = new Date("2026-12-23T03:30:00.000Z");
const settings = "company_settings/platform-org";

beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, {
    "organizations/platform-org": organization("platform-org", "platform"),
    "organizations/acme": organization("acme", "tenant"),
    [settings]: { org_id: "platform-org", reminders_enabled: true, created_at: NOW },
    "profiles/staff": profile("staff", "super_admin", "platform-org"),
    "profiles/admin": profile("admin", "org_admin", "acme", { email: "admin@example.test" }),
    "profiles/worker": profile("worker", "org_employee", "acme"),
    "training_requests/training": {
      id: "training",
      title: "Assigned: ISO 9001",
      status: "scheduled",
      training_date: "2026-12-24",
      employee_ids: ["worker"],
      created_at: NOW,
    },
    "training_participant_payments/w": payment("w", "worker", null, {
      payment_link_sent_at: "2026-12-20T06:00:00.000Z",
    }),
    "trainee_evaluations/e": {
      id: "e",
      training_request_id: "training",
      user_id: "worker",
      status: "link_sent",
      link_sent_at: "2026-12-21T06:00:00.000Z",
      created_at: NOW,
    },
  });
});

async function notifications() {
  let rows: Array<Record<string, unknown>> = [];
  await env.withSecurityRulesDisabled(async (ctx) => {
    const snap = await getDocs(collection(ctx.firestore(), "app_notifications"));
    rows = snap.docs.map((d) => d.data());
  });
  return rows;
}

it("nothing is sent until reminders are switched on", async () => {
  await seed(env, { [settings]: { org_id: "platform-org", created_at: NOW } });
  expect(await runReminders(today, null)).toEqual({ enabled: false, due: 0, sent: 0 });
  expect(await notifications()).toHaveLength(0);
});

it("each reminder is sent once, even when the learner deletes it", async () => {
  // Two runs at the same moment, as after a retry.
  const both = await Promise.all([runReminders(today, null), runReminders(today, null)]);
  expect(both[0].sent + both[1].sent).toBe(3);
  const rows = await notifications();
  expect(rows.map((r) => [r.kind, r.user_id]).sort()).toEqual([
    ["payment_reminder", "admin"],
    ["test_reminder", "worker"],
    ["training_reminder", "worker"],
  ]);

  const mine = rows.find((r) => r.kind === "training_reminder")!;
  const db = env.authenticatedContext("worker").firestore();
  const ref = doc(db, "app_notifications", String(mine.id));
  await assertSucceeds(updateDoc(ref, { read_at: NOW, updated_at: NOW }));
  await assertSucceeds(deleteDoc(ref));
  expect((await runReminders(today, null)).sent).toBe(0);
  expect(await notifications()).toHaveLength(2);
  await assertFails(getDoc(doc(db, "reminder_log", String(mine.id))));
});

it("email goes only to people with an address, and a failure is recorded", async () => {
  const calls: Array<{ to: string[] }> = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    calls.push(JSON.parse(init.body));
    return new Response("{}", { status: 401 });
  });
  const email = { apiKey: "key", from: "Training <training@example.test>" };
  expect((await runReminders(today, email)).sent).toBe(3);
  const toAdmin = calls.filter((c) => c.to[0] === "admin@example.test");
  expect(toAdmin).toHaveLength(1);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const log = await getDocs(collection(ctx.firestore(), "reminder_log"));
    const outcome = log.docs.map((d) => d.data()).find((r) => r.kind === "payment_reminder");
    expect(outcome?.email).toBe("The email key is not valid.");
  });
  await runReminders(today, email);
  expect(calls.filter((c) => c.to[0] === "admin@example.test")).toHaveLength(1);
});

it("staff can save the switch on a full settings document", async () => {
  const text = Object.fromEntries(
    [
      "ai_provider", "ai_model", "ai_system_prompt", "letterhead_company_name",
      "letterhead_tagline", "letterhead_header", "letterhead_footer", "letterhead_logo_url",
      "letterhead_primary_color", "letterhead_accent_color", "letterhead_signatory_name",
      "letterhead_signatory_designation", "bank_name", "bank_account_name",
      "bank_account_number", "bank_ifsc", "bank_branch", "bank_upi_id",
      "theme_primary_color", "theme_accent_color", "theme_mode", "theme_sidebar_style",
      "meeting_default_platform",
    ].map((name) => [name, "x"]),
  );
  await seed(env, {
    [settings]: {
      org_id: "platform-org", ...text, ai_enabled: false, ai_api_key: null,
      letterhead_show_gst: true, invoice_gst_applicable: true, invoice_gst_rate_percent: 18,
      invoice_sac_code: "999293", invoice_prefix: "QI", invoice_pan: null,
      invoice_state_code: null, meeting_prefer_free_external: true, meeting_mute_on_entry: true,
      meeting_waiting_room: false, meeting_allow_screen_share: true, meeting_allow_chat: true,
      meeting_recording_enabled: false, meeting_ai_summary_enabled: false,
      created_at: NOW, updated_at: NOW,
    },
  });
  const change = { reminders_enabled: true };
  const as = (uid: string) => doc(env.authenticatedContext(uid).firestore(), settings);
  await assertSucceeds(updateDoc(as("staff"), change));
  await assertFails(updateDoc(as("worker"), change));
});
