import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, test } from "node:test";

// Secret Manager itself is not on the emulators: these tests check what is sent.
delete process.env.FIRESTORE_EMULATOR_HOST;
process.env.GCLOUD_PROJECT = "demo";
const require = createRequire(import.meta.url);
const { getApp } = require("firebase-admin/app");
const { adminDb } = require("../lib/firebaseAdmin.js");
const { readAiKey, saveAiKey } = require("../lib/lib/aiKeys.js");

getApp().options.credential.getAccessToken = async () => ({ access_token: "token" });
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const BASE = "https://secretmanager.googleapis.com/v1/projects/demo/secrets/ai-provider-keys";
const base64 = (text) => Buffer.from(text).toString("base64");

function secretManager(answers) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer token");
    calls.push([init.method, url.replace(BASE, ""), init.body && JSON.parse(init.body)]);
    return answers[url.replace(BASE, "")]();
  };
  return calls;
}

/** One provider row, in place of the database. */
function database(row) {
  adminDb.collection = () => ({ doc: () => ({}) });
  adminDb.runTransaction = (run) =>
    run({
      get: async () => ({ exists: Boolean(row), get: (field) => row?.[field] }),
      update: (_ref, patch) => Object.assign(row, patch),
    });
}

test("a new key is a new version, and the one before is destroyed", async () => {
  const row = { key_version: "6" };
  database(row);
  const calls = secretManager({
    ":addVersion": () =>
      Response.json({ name: "projects/1/secrets/ai-provider-keys/versions/7", state: "ENABLED" }),
    "/versions/6:destroy": () => Response.json({ state: "DESTROYED" }),
  });
  assert.equal(await saveAiKey("p", "sk-test-1234567890abcd"), "abcd");
  assert.equal(row.key_version, "7");
  assert.deepEqual(calls, [
    ["POST", ":addVersion", { payload: { data: base64("sk-test-1234567890abcd") } }],
    ["POST", "/versions/6:destroy", {}],
  ]);
});

test("a key is read by its version, once", async () => {
  const calls = secretManager({
    "/versions/9:access": () => Response.json({ payload: { data: base64("the key") } }),
  });
  assert.equal(await readAiKey("9"), "the key");
  assert.equal(await readAiKey("9"), "the key");
  assert.deepEqual(calls, [["GET", "/versions/9:access", undefined]]);
});

test("a refused save changes nothing, and the error does not hold the key", async () => {
  const row = { key_version: "6" };
  database(row);
  secretManager({ ":addVersion": () => new Response("not allowed", { status: 403 }) });
  await assert.rejects(saveAiKey("p", "sk-test-secret"), (err) => {
    assert.match(err.message, /403: not allowed/);
    assert.doesNotMatch(err.message, /sk-test/);
    return true;
  });
  assert.deepEqual(row, { key_version: "6" });
});
