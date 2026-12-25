import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response as ExpressResponse } from "express";
import {
  createAdminClient,
  handlePreflightOrMethod,
  isApprovedQiStaff,
  sendJson,
  verifyBearerUser,
} from "../firebaseAdmin";
import {
  generateAiJson,
  parseJsonObjectFromAi,
  resolvePlatformAiConfig,
} from "../lib/aiClient";
import { escapeHtml, sanitizeHttpUrl } from "../lib/html";

type JsonResult = { status: number; payload: Record<string, unknown> };

type Body = {
  traineeName?: string;
  programmeTitle?: string;
  whenLabel?: string;
  venue?: string;
  platformLabel?: string;
  trainerName?: string;
  meetingLink?: string;
  meetingPassword?: string;
  tone?: string;
  messageType?: string;
  language?: string;
  length?: string;
  extraInstructions?: string;
};

export async function handleDraftTrainingInvitationEmail(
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
        { error: "Only Quality International staff can draft invitation emails." },
        403,
      );
    }

    const body = (req.body ?? {}) as Body;
    const programmeTitle = (body.programmeTitle?.trim() || "Training Programme").slice(0, 200);
    const traineeName = (body.traineeName?.trim() || "Trainee").slice(0, 120);
    const whenLabel = (body.whenLabel?.trim() || "TBD").slice(0, 120);
    const venue = (body.venue?.trim() || "").slice(0, 300);
    const platformLabel = (
      body.platformLabel?.trim() || (venue ? "" : "Online Meeting")
    ).slice(0, 80);
    const trainerName = (body.trainerName?.trim() || "Trainer").slice(0, 120);
    const meetingLink = sanitizeHttpUrl(body.meetingLink);
    const meetingPassword = (body.meetingPassword?.trim() || "").slice(0, 120);
    const tone = (body.tone?.trim() || "professional").slice(0, 60);
    const messageType = (body.messageType?.trim() || "invitation").slice(0, 60);
    const language = (body.language?.trim() || "english").slice(0, 60);
    const length = (body.length?.trim() || "medium").slice(0, 40);
    const extraInstructions = (body.extraInstructions?.trim() || "").slice(0, 1000);

    const admin = createAdminClient();
    const aiResolved = await resolvePlatformAiConfig(admin);
    if (!aiResolved.config) {
      return json(
        { error: aiResolved.error ?? "AI is not configured." },
        aiResolved.status ?? 400,
      );
    }

    const systemPrompt = [
      aiResolved.config.systemPrompt ||
        "You are an expert corporate training communication writer.",
      "Write a training invitation email for Quality International.",
      "Return ONLY valid JSON with this shape:",
      '{"subject":"...","htmlBody":"<p>...</p>"}',
      "htmlBody must be clean HTML fragments only (p, ul, li, strong, a, br). No markdown, no scripts, no full HTML document.",
      "Include a clear Join Meeting CTA when a meeting link is provided.",
      "Use {{name}} exactly once as the trainee greeting placeholder (e.g. Hello {{name}},).",
      "Do not invent fake dates, links, or trainer names — use the provided facts.",
    ].join("\n");

    const userPrompt = [
      `Tone: ${tone}`,
      `Message type: ${messageType}`,
      `Language: ${language}`,
      `Length: ${length}`,
      `Sample trainee name (for preview context): ${traineeName}`,
      `Programme: ${programmeTitle}`,
      `Date & time: ${whenLabel}`,
      venue ? `Venue: ${venue}` : "",
      platformLabel
        ? `Platform: ${platformLabel}`
        : "In person at the venue; there is no online meeting.",
      `Trainer: ${trainerName}`,
      !platformLabel
        ? ""
        : meetingLink
          ? `Meeting link: ${meetingLink}`
          : "Meeting link: not provided yet",
      !platformLabel
        ? ""
        : meetingPassword
          ? `Meeting password/passcode: ${meetingPassword}`
          : "Meeting password: not required / not provided",
      "Mention that the training is also available in the learner portal under Assigned Trainings.",
      extraInstructions ? `Extra instructions:\n${extraInstructions}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const raw = await generateAiJson({
      provider: aiResolved.config.provider,
      model: aiResolved.config.model,
      apiKey: aiResolved.config.apiKey,
      systemPrompt,
      userPrompt,
      temperature: 0.55,
    });

    const parsed = parseJsonObjectFromAi<{
      subject?: string;
      htmlBody?: string;
    }>(raw);

    let subject = String(parsed.subject ?? "").trim();
    let htmlBody = String(parsed.htmlBody ?? "")
      .trim()
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    if (!subject) subject = `Training Invitation: ${programmeTitle}`;
    if (!htmlBody) throw new Error("AI returned empty email body.");
    if (!htmlBody.includes("{{name}}")) {
      htmlBody = `<p>Hello {{name}},</p>${htmlBody}`;
    }

    const previewHtml = htmlBody.replaceAll("{{name}}", escapeHtml(traineeName));

    return json({
      ok: true,
      subject,
      htmlBody,
      previewHtml,
    });
  } catch (err) {
    logger.error("handleDraftTrainingInvitationEmail failed", { err });
    const message =
      err instanceof Error ? err.message : "Failed to draft invitation email.";
    return json({ error: message }, 500);
  }
}

function json(payload: Record<string, unknown>, status = 200): JsonResult {
  return { status, payload };
}
