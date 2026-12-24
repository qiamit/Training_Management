import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response as ExpressResponse } from "express";
import {
  handlePreflightOrMethod,
  isApprovedQiStaff,
  sendJson,
  verifyBearerUser,
} from "../firebaseAdmin";
import {
  AiNotReadyError,
  gradeAnswers,
  type AnswerIn,
  type QuestionIn,
} from "../lib/gradeAnswers";

type JsonResult = { status: number; payload: Record<string, unknown> };

type Body = {
  programmeTitle?: string;
  questions?: QuestionIn[];
  answers?: AnswerIn[];
  passPercent?: number;
};

export async function handleEvaluateTraineeAnswers(
  req: Request,
  res: ExpressResponse,
): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;
  const result = await runHandler(req);
  sendJson(req, res, result.payload, result.status);
}

async function runHandler(req: Request): Promise<JsonResult> {
  try {
    const authResult = await verifyBearerUser(req);
    if (!authResult.caller) {
      return json(
        { error: authResult.error ?? "Unauthorized" },
        authResult.status ?? 401,
      );
    }

    if (!isApprovedQiStaff(authResult.caller.profile)) {
      return json(
        { error: "Only Quality International staff can run AI evaluation." },
        403,
      );
    }

    const body = (req.body ?? {}) as Body;
    const questions = Array.isArray(body.questions)
      ? body.questions.slice(0, 200)
      : [];
    const answers = Array.isArray(body.answers)
      ? body.answers.slice(0, 200)
      : [];
    const programmeTitle = String(body.programmeTitle ?? "Training")
      .trim()
      .slice(0, 200);
    const parsedPassPercent = Number(body.passPercent ?? 60);
    const passPercent =
      Number.isFinite(parsedPassPercent) &&
      parsedPassPercent >= 0 &&
      parsedPassPercent <= 100
        ? parsedPassPercent
        : 60;

    if (questions.length === 0) {
      return json({ error: "questions are required" }, 400);
    }

    const graded = await gradeAnswers({
      programmeTitle,
      questions,
      answers,
      passPercent,
    });
    return json({ ok: true, ...graded });
  } catch (err) {
    if (err instanceof AiNotReadyError) {
      return json({ error: err.message }, err.status);
    }
    logger.error("handleEvaluateTraineeAnswers failed", { err });
    return json(
      {
        error:
          err instanceof Error ? err.message : "Failed to evaluate answers.",
      },
      500,
    );
  }
}

function json(payload: Record<string, unknown>, status = 200): JsonResult {
  return { status, payload };
}
