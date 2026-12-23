// Runs against a fake fetch: no email or WhatsApp message is ever sent.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, beforeEach, test } from "node:test";

const require = createRequire(import.meta.url);
const {
  mapLimited,
  messageDeliverySecrets,
  readDeliveryConfig,
  sendEmail,
  sendWhatsappTemplate,
} = require("../lib/lib/messageDelivery.js");

const realFetch = globalThis.fetch;
let calls;
let replies;

beforeEach(() => {
  calls = [];
  replies = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const [status, body, headers] = replies.shift() ?? [200, {}];
    return new Response(JSON.stringify(body), { status, headers });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const { name } of messageDeliverySecrets) delete process.env[name];
});

const email = { apiKey: "key", from: "Training <training@example.test>" };
const mail = { to: "a@example.test", subject: "S", html: "<p>Hi</p>", idempotencyKey: "one/a" };
const whatsapp = {
  token: "token",
  phoneNumberId: "123",
  graphVersion: "v25.0",
  templateName: "training_invitation",
  templateLanguage: "en",
};

test("the invitation function is given every delivery secret", () => {
  const { sendTrainingInvitation } = require("../lib/index.js");
  assert.deepEqual(
    sendTrainingInvitation.__endpoint.secretEnvironmentVariables.map((s) => s.key).sort(),
    ["INVITE_FROM_EMAIL", "RESEND_API_KEY", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
  );
});

test("missing and not-set values leave a channel off", () => {
  process.env.RESEND_API_KEY = "key";
  process.env.INVITE_FROM_EMAIL = "not-set";
  process.env.WHATSAPP_ACCESS_TOKEN = "token\n";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "123";
  const config = readDeliveryConfig();
  assert.equal(config.email, null);
  assert.deepEqual(config.missing, { email: ["INVITE_FROM_EMAIL"], whatsapp: [] });
  assert.equal(config.whatsapp.token, "token");
});

test("a rate-limited email is retried with the same idempotency key", async () => {
  replies = [[429, { name: "rate_limit_exceeded" }, { "retry-after": "0.01" }], [200, { id: "1" }]];
  assert.deepEqual(await sendEmail(email, mail), { ok: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers["Idempotency-Key"], "one/a");
  assert.deepEqual(calls[0], calls[1]);
});

test("a used-up email quota is reported and not retried", async () => {
  replies = [[429, { name: "daily_quota_exceeded" }]];
  const result = await sendEmail(email, mail);
  assert.equal(calls.length, 1);
  assert.match(result.reason, /limit has been reached/);
});

test("a refused sender and a dead connection are both failures", async () => {
  replies = [[403, { name: "validation_error" }]];
  assert.match((await sendEmail(email, mail)).reason, /domain is verified/);
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  assert.equal((await sendEmail(email, mail)).ok, false);
});

test("WhatsApp invitations use the template with single-line values", async () => {
  const result = await sendWhatsappTemplate(whatsapp, {
    to: "919000000001",
    values: ["Asha\nRao", "ISO  17025", ""],
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, "https://graph.facebook.com/v25.0/123/messages");
  assert.equal(calls[0].body.type, "template");
  assert.equal(calls[0].body.template.name, "training_invitation");
  assert.deepEqual(
    calls[0].body.template.components[0].parameters.map((p) => p.text),
    ["Asha Rao", "ISO 17025", "-"],
  );
});

test("an unapproved WhatsApp template is named in the reason", async () => {
  replies = [[404, { error: { code: 132001 } }]];
  const result = await sendWhatsappTemplate(whatsapp, { to: "91", values: ["x"] });
  assert.match(result.reason, /training_invitation.*not approved/);
});

test("mapLimited keeps order and never exceeds the limit", async () => {
  let running = 0;
  let most = 0;
  const out = await mapLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14]);
  assert.equal(most, 3);
});
