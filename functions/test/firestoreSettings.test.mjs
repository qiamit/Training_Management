import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);

test("a field left undefined does not stop a save", () => {
  process.env.GCLOUD_PROJECT ??= "demo-test";
  const { adminDb } = require("../lib/firebaseAdmin.js");
  // AI question papers have optional fields (options, correct answer). Checked
  // when the write is queued, so nothing is sent anywhere.
  assert.doesNotThrow(() =>
    adminDb.batch().set(adminDb.doc("checks/one"), {
      questions: [{ text: "Written question", options: undefined }],
    }),
  );
});
