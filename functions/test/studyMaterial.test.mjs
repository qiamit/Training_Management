import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const {
  assignedProgrammeIds,
  isSharedWithLearners,
  toStudyMaterialItem,
  withoutTrainerNotes,
} = require("../lib/lib/studyMaterial.js");
const { safeJsonForScript } = require("../lib/lib/html.js");

test("only trainings confirmed by QI staff count as assigned", () => {
  const request = (programme_id, status, employee_ids = ["me"]) => ({
    programme_id,
    status,
    employee_ids,
  });
  const ids = assignedProgrammeIds({
    userId: "me",
    requests: [
      request("scheduled", "scheduled"),
      request("done", "completed"),
      request("pending", "pending"),
      request("rejected", "rejected"),
      request("cancelled", "cancelled"),
      request("other", "scheduled", ["someone-else"]),
      request(null, "scheduled"),
    ],
    assignments: [
      { user_id: "me", programme_id: "direct", status: "active" },
      { user_id: "me", programme_id: "ended", status: "inactive" },
      { user_id: "someone-else", programme_id: "other", status: "active" },
    ],
  });
  assert.deepEqual(ids.sort(), ["direct", "done", "scheduled"]);
});

test("question papers and answer sheets are never shared", () => {
  const shared = (category, shared_with_learners = true) =>
    isSharedWithLearners({ category, shared_with_learners });
  assert.equal(shared("matter_files"), true);
  assert.equal(shared("presentation"), true);
  assert.equal(shared("question_paper"), false);
  assert.equal(shared("answer_sheet"), false);
  assert.equal(isSharedWithLearners({ category: "matter_files" }), false);
  assert.equal(shared("matter_files", "true"), false);
});

test("a file's address is not sent, and unsafe links are dropped", () => {
  const file = toStudyMaterialItem({
    id: "a",
    file_name: "Guide.pdf",
    source_type: "file",
    file_url: "https://storage.example/secret?token=1",
    storage_path: "p/matter_files/guide.pdf",
  });
  assert.equal(file.url, null);
  assert.ok(!JSON.stringify(file).includes("secret"));
  const link = (file_url) =>
    toStudyMaterialItem({ id: "b", source_type: "website", file_url });
  assert.equal(link("https://example.test/x").url, "https://example.test/x");
  assert.equal(link("javascript:alert(1)"), null);
});

test("trainer notes are removed from AI presentations", () => {
  const deck = (json) =>
    `<script>const slides = ${json};\n    let index = 0; /* Trainer note: */</script>`;
  const slides = [
    { title: "A $& [1]; let x", bullets: ["</script>"], notes: "Ask about X" },
    { title: "B", notes: "Answer is 42" },
  ];
  const clean = withoutTrainerNotes(deck(safeJsonForScript([slides[1]])));
  assert.ok(!clean.includes("Answer is 42"));
  assert.ok(clean.includes('"title":"B"'));
  // Slide text that looks like the end of the list: refuse, never leak.
  const tricky = withoutTrainerNotes(deck(safeJsonForScript(slides)));
  assert.ok(tricky === null || !tricky.includes("Ask about X"));
  assert.equal(withoutTrainerNotes("<p>Trainer note: hi</p>"), null);
  assert.equal(withoutTrainerNotes("<p>Plain page</p>"), "<p>Plain page</p>");
});
