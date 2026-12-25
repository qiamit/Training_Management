import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

process.env.GCLOUD_PROJECT ??= "demo-test";
const require = createRequire(import.meta.url);
const { correctOptionFrom } = require("../lib/lib/answerKey.js");
const {
  buildQuestionPaperHtml,
  parsePaper,
} = require("../lib/handlers/generateQuestionPaper.js");

const OPTIONS = ["Clause 4", "Clause 6.4", "Clause 7.6", "Clause 8"];

test("the answer's text finds its option, with or without a letter in front", () => {
  assert.equal(correctOptionFrom(OPTIONS, "Clause 7.6"), 2);
  assert.equal(correctOptionFrom(OPTIONS, " c.  clause 7.6. "), 2);
  assert.equal(correctOptionFrom(["A. Yes", "B. No"], "No"), 1);
  assert.equal(correctOptionFrom(OPTIONS, "B"), 1);
  assert.equal(correctOptionFrom(OPTIONS, "(d)"), 3);
});

test("an option that is itself a letter wins over the letter's position", () => {
  assert.equal(correctOptionFrom(["B", "A", "D", "C"], "A"), 1);
});

test("an unclear answer gives no key, so the question goes to the AI", () => {
  assert.equal(correctOptionFrom(OPTIONS, "Clause 5"), undefined);
  assert.equal(correctOptionFrom(OPTIONS, "H"), undefined);
  assert.equal(correctOptionFrom(["Yes", "yes", "No"], "Yes"), undefined);
  assert.equal(correctOptionFrom(OPTIONS, undefined), undefined);
  assert.equal(correctOptionFrom(OPTIONS, 2), undefined);
  assert.equal(correctOptionFrom(undefined, "Clause 4"), undefined);
});

test("the key is saved with the paper and never printed on it", () => {
  const question = (correctOption) => ({
    sections: [
      {
        name: "Section A",
        questions: [
          { number: 1, text: "Which clause?", marks: 2, type: "mcq", options: OPTIONS, correctOption },
          { number: 2, text: "Explain.", marks: 5, type: "written" },
        ],
      },
    ],
  });
  const paper = parsePaper(JSON.stringify(question("Clause 6.4")), "Paper");
  assert.equal(paper.sections[0].questions[0].correctOptionIndex, 1);
  assert.equal(paper.sections[0].questions[1].correctOptionIndex, undefined);
  const withoutKey = parsePaper(JSON.stringify(question("")), "Paper");
  assert.equal(buildQuestionPaperHtml(paper), buildQuestionPaperHtml(withoutKey));
});
