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
import { escapeHtml, sanitizeHttpUrl } from "../lib/html";

type JsonResult = { status: number; payload: Record<string, unknown> };

type Body = {
  sessionId?: string;
  trainingRequestId?: string;
  participantIds?: string[];
  programmeTitle?: string;
  meetingPlatform?: string;
  meetingLink?: string;
  meetingPassword?: string;
  startsAt?: string;
  trainerName?: string;
  emailSubject?: string;
  emailHtmlTemplate?: string;
};

const MAX_PARTICIPANTS_PER_BATCH = 200;
const EXTERNAL_FETCH_TIMEOUT_MS = 20_000;

export async function handleSendTrainingInvitation(
  req: Request,
  res: ExpressResponse,
): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;
  const result = await runHandler(req);
  sendJson(req, res, result.payload, result.status);
}

async function runHandler(req: Request): Promise<JsonResult> {
  try {
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.INVITE_FROM_EMAIL || "onboarding@resend.dev";
    const whatsappToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const whatsappPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const whatsappGraphVersion = process.env.WHATSAPP_GRAPH_VERSION || "v21.0";

    const authResult = await verifyBearerUser(req);
    if (!authResult.caller) {
      return json(
        { error: authResult.error ?? "Unauthorized" },
        authResult.status ?? 401,
      );
    }

    if (!isApprovedQiStaff(authResult.caller.profile)) {
      return json({ error: "Forbidden" }, 403);
    }

    const body = (req.body ?? {}) as Body;
    const rawIds = Array.isArray(body.participantIds) ? body.participantIds : [];
    const participantIds = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    ).slice(0, MAX_PARTICIPANTS_PER_BATCH);

    if (!participantIds.length) {
      return json({ error: "No participants selected." }, 400);
    }

    const admin = createAdminClient();
    const { data: people, error: peopleError } = await admin
      .from("profiles")
      .select("id, full_name, email, mobile")
      .in("id", participantIds);

    if (peopleError) {
      logger.error("Failed loading invitation participants", { peopleError });
      return json({ error: "Failed to load participants." }, 500);
    }

    const platformLabel = platformName(body.meetingPlatform || "other");
    const when = formatStartsAtIst(body.startsAt);
    const title = String(body.programmeTitle || "Training Session").trim().slice(0, 200);
    const link = sanitizeHttpUrl(body.meetingLink);
    const password = String(body.meetingPassword ?? "").trim().slice(0, 120);
    const trainer = String(body.trainerName || "Trainer").trim().slice(0, 120);

    let emailsSent = 0;
    let whatsappSent = 0;
    let appNotificationsCreated = 0;
    const failures: string[] = [];
    const whatsappLinks: string[] = [];

    const personList = (people ?? []) as Array<{
      id: string;
      full_name?: string | null;
      email?: string | null;
      mobile?: string | null;
    }>;

    const notificationRows = personList.map((person) => ({
      user_id: person.id,
      title: `Training Invitation: ${title}`,
      body: buildPlainText({
        name: person.full_name || "Trainee",
        title,
        when,
        platformLabel,
        trainer,
        link,
        password,
      }),
      link: link || null,
      kind: "training_invitation",
      metadata: {
        session_id: body.sessionId ?? null,
        training_request_id: body.trainingRequestId ?? null,
        programme_title: title,
        meeting_platform: body.meetingPlatform ?? null,
        meeting_password: password || null,
        starts_at: body.startsAt ?? null,
      },
    }));

    if (notificationRows.length) {
      const { error: notifError, data: inserted } = await admin
        .from("app_notifications")
        .insert(notificationRows)
        .select("id");
      if (notifError) {
        failures.push(`App notifications: ${notifError.message}`);
      } else {
        appNotificationsCreated = inserted?.length ?? notificationRows.length;
      }
    }

    const safeTemplate = body.emailHtmlTemplate?.trim()
      ? stripScriptTags(body.emailHtmlTemplate.trim())
      : "";

    await Promise.allSettled(
      personList.map(async (person) => {
        const personName = person.full_name || "Trainee";
        const plain = buildPlainText({
          name: personName,
          title,
          when,
          platformLabel,
          trainer,
          link,
          password,
        });

        if (resendKey) {
          if (!person.email) {
            failures.push(`${personName || person.id}: missing email`);
          } else {
            try {
              const html = safeTemplate
                ? safeTemplate.replaceAll("{{name}}", escapeHtml(personName))
                : buildEmailHtml({
                    name: personName,
                    title,
                    when,
                    platformLabel,
                    trainer,
                    link,
                    password,
                  });
              const subject =
                body.emailSubject?.trim().slice(0, 200) ||
                `Training Invitation: ${title}`;
              const res = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${resendKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from: fromEmail,
                  to: [person.email],
                  subject,
                  html,
                }),
                signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
              });
              if (!res.ok) {
                const errText = await res.text();
                logger.warn("Resend email failed", {
                  to: person.email,
                  status: res.status,
                  errText: errText.slice(0, 300),
                });
                failures.push(`${person.email}: email delivery failed (HTTP ${res.status})`);
              } else {
                emailsSent += 1;
              }
            } catch (emailErr) {
              logger.warn("Resend email exception", { to: person.email, emailErr });
              failures.push(`${person.email}: email delivery error`);
            }
          }
        }

        const mobileDigits = normalizeMobile(person.mobile);
        if (mobileDigits) {
          const waLink = `https://wa.me/${mobileDigits}?text=${encodeURIComponent(plain)}`;
          whatsappLinks.push(waLink);

          if (whatsappToken && whatsappPhoneId) {
            try {
              const waRes = await fetch(
                `https://graph.facebook.com/${whatsappGraphVersion}/${whatsappPhoneId}/messages`,
                {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${whatsappToken}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    messaging_product: "whatsapp",
                    to: mobileDigits,
                    type: "text",
                    text: { body: plain.slice(0, 4000) },
                  }),
                  signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
                },
              );
              if (!waRes.ok) {
                const errText = await waRes.text();
                logger.warn("WhatsApp send failed", {
                  to: mobileDigits,
                  status: waRes.status,
                  errText: errText.slice(0, 300),
                });
                failures.push(
                  `WhatsApp ${mobileDigits}: delivery failed (HTTP ${waRes.status})`,
                );
              } else {
                whatsappSent += 1;
              }
            } catch (waErr) {
              logger.warn("WhatsApp send exception", { to: mobileDigits, waErr });
              failures.push(`WhatsApp ${mobileDigits}: delivery error`);
            }
          }
        } else {
          failures.push(`${personName || person.id}: missing mobile for WhatsApp`);
        }
      }),
    );

    return json({
      ok: true,
      emailsSent,
      whatsappSent,
      appNotificationsCreated,
      emailConfigured: Boolean(resendKey),
      whatsappConfigured: Boolean(whatsappToken && whatsappPhoneId),
      whatsappLinks,
      failures,
      participantCount: participantIds.length,
    });
  } catch (err) {
    logger.error("handleSendTrainingInvitation failed", { err });
    return json({ error: "Failed to send training invitations." }, 500);
  }
}

function formatStartsAtIst(raw: string | undefined): string {
  if (!raw) return "TBD";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "TBD";
  return d.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

function stripScriptTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

function platformName(value: string) {
  switch (value) {
    case "zoom":
      return "Zoom Meeting";
    case "google_meet":
      return "Google Meet";
    case "webex":
      return "Webex";
    case "teams":
      return "Microsoft Teams";
    default:
      return "Online Meeting";
  }
}

function buildPlainText(args: {
  name: string;
  title: string;
  when: string;
  platformLabel: string;
  trainer: string;
  link: string;
  password?: string;
}) {
  return [
    `Hello ${args.name},`,
    "",
    "You are invited to the following training:",
    `Programme: ${args.title}`,
    `Date & time: ${args.when}`,
    `Platform: ${args.platformLabel}`,
    `Trainer: ${args.trainer}`,
    args.link ? `Join meeting: ${args.link}` : "",
    args.password ? `Meeting password: ${args.password}` : "",
    "",
    "This training is also available in your portal under Assigned Trainings.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function buildEmailHtml(args: {
  name: string;
  title: string;
  when: string;
  platformLabel: string;
  trainer: string;
  link: string;
  password?: string;
}) {
  const password = args.password?.trim() || "";
  return `
    <div style="font-family:Segoe UI,Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h2 style="margin:0 0 12px">Training Invitation</h2>
      <p>Hello ${escapeHtml(args.name)},</p>
      <p>You are invited to the following training:</p>
      <ul>
        <li><strong>Programme:</strong> ${escapeHtml(args.title)}</li>
        <li><strong>Date &amp; time:</strong> ${escapeHtml(args.when)}</li>
        <li><strong>Platform:</strong> ${escapeHtml(args.platformLabel)}</li>
        <li><strong>Trainer:</strong> ${escapeHtml(args.trainer)}</li>
        ${
          password
            ? `<li><strong>Meeting password:</strong> ${escapeHtml(password)}</li>`
            : ""
        }
      </ul>
      ${
        args.link
          ? `<p><a href="${escapeHtml(args.link)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:600">Join Meeting</a></p><p style="font-size:12px;color:#64748b">Or open: ${escapeHtml(args.link)}</p>`
          : ""
      }
      <p style="margin-top:18px;font-size:13px;color:#64748b">
        This training is also available in your portal under <strong>Assigned Trainings</strong>.
      </p>
    </div>
  `;
}

function normalizeMobile(mobile: string | null | undefined) {
  if (!mobile) return "";
  const trimmed = mobile.trim();
  const hasExplicitPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/\D/g, "");
  if (!hasExplicitPlus && digits.length === 10) {
    digits = `91${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

function json(payload: Record<string, unknown>, status = 200): JsonResult {
  return { status, payload };
}
