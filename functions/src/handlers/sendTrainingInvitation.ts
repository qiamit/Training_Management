import crypto from "node:crypto";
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
import {
  mapLimited,
  readDeliveryConfig,
  sendEmail,
  sendWhatsappTemplate,
  type SendResult,
} from "../lib/messageDelivery";

type JsonResult = { status: number; payload: Record<string, unknown> };

type Body = {
  sessionId?: string;
  trainingRequestId?: string;
  participantIds?: string[];
  programmeTitle?: string;
  /** online (default), onsite or hybrid. */
  mode?: string;
  /** Address of an onsite or hybrid training. */
  venue?: string;
  meetingPlatform?: string;
  meetingLink?: string;
  meetingPassword?: string;
  startsAt?: string;
  trainerName?: string;
  emailSubject?: string;
  emailHtmlTemplate?: string;
};

type ChannelStatus = "sent" | "failed" | "not_configured";
type ChannelResult = { status: ChannelStatus; reason?: string };

/** What happened for one participant, shown as a row in the app. */
type ParticipantResult = {
  id: string;
  name: string;
  app: ChannelResult;
  email: ChannelResult;
  whatsapp: ChannelResult;
  /** Opens WhatsApp with the invitation typed in, for sending by hand. */
  whatsappLink: string | null;
};

// The app sends larger groups in several calls (see core-pages.tsx).
const MAX_PARTICIPANTS_PER_BATCH = 50;
// Resend allows 10 requests a second per team; five at a time stays near it.
const PARALLEL_SENDS = 5;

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
    );

    if (!participantIds.length) {
      return json({ error: "No participants selected." }, 400);
    }
    if (participantIds.length > MAX_PARTICIPANTS_PER_BATCH) {
      return json(
        {
          error: `Send to at most ${MAX_PARTICIPANTS_PER_BATCH} participants at a time.`,
        },
        400,
      );
    }

    const delivery = readDeliveryConfig();

    const admin = createAdminClient();
    const { data: people, error: peopleError } = await admin
      .from("profiles")
      .select("id, full_name, email, mobile")
      .in("id", participantIds);

    if (peopleError) {
      logger.error("Failed loading invitation participants", { peopleError });
      return json({ error: "Failed to load participants." }, 500);
    }

    const mode = body.mode === "onsite" || body.mode === "hybrid" ? body.mode : "online";
    const platformLabel =
      mode === "onsite" ? "" : platformName(body.meetingPlatform || "other");
    const venue =
      mode === "online"
        ? ""
        : String(body.venue ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (mode !== "online" && !venue) {
      return json({ error: "Enter the venue of this training." }, 400);
    }
    const when = formatStartsAtIst(body.startsAt);
    const title = String(body.programmeTitle || "Training Session").trim().slice(0, 200);
    const link = mode === "onsite" ? "" : sanitizeHttpUrl(body.meetingLink);
    const password =
      mode === "onsite" ? "" : String(body.meetingPassword ?? "").trim().slice(0, 120);
    const trainer = String(body.trainerName || "Trainer").trim().slice(0, 120);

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
        venue,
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
        meeting_platform: mode === "onsite" ? null : (body.meetingPlatform ?? null),
        venue: venue || null,
        meeting_password: password || null,
        starts_at: body.startsAt ?? null,
      },
    }));

    let appResult: ChannelResult = { status: "sent" };
    if (notificationRows.length) {
      const { error: notifError } = await admin
        .from("app_notifications")
        .insert(notificationRows)
        .select("id");
      if (notifError) {
        logger.error("Failed creating invitation notifications", { notifError });
        appResult = {
          status: "failed",
          reason: "The portal invitation could not be saved.",
        };
      }
    }

    const safeTemplate = body.emailHtmlTemplate?.trim()
      ? stripScriptTags(body.emailHtmlTemplate.trim())
      : "";

    const subject =
      body.emailSubject?.trim().slice(0, 200) || `Training Invitation: ${title}`;
    // One id per press of Send: a retried request cannot email anyone twice,
    // while a deliberate resend later still goes out.
    const sendId = crypto.randomUUID();

    const results = await mapLimited(
      personList,
      PARALLEL_SENDS,
      async (person): Promise<ParticipantResult> => {
        const name = person.full_name || "Trainee";
        const details = {
          name,
          title,
          when,
          platformLabel,
          venue,
          trainer,
          link,
          password,
        };
        const emailTo = person.email?.trim() ?? "";
        const mobileDigits = normalizeMobile(person.mobile);

        const sendTheEmail = async (): Promise<ChannelResult> => {
          if (!delivery.email) return { status: "not_configured" };
          if (!emailTo) {
            return { status: "failed", reason: "No email address on the profile." };
          }
          return toChannelResult(
            await sendEmail(delivery.email, {
              to: emailTo,
              subject,
              html: safeTemplate
                ? safeTemplate.replaceAll("{{name}}", () => escapeHtml(name))
                : buildEmailHtml(details),
              idempotencyKey: `${sendId}/${person.id}`,
            }),
          );
        };

        const sendTheWhatsapp = async (): Promise<ChannelResult> => {
          if (!mobileDigits) {
            return { status: "failed", reason: "No valid mobile number on the profile." };
          }
          if (!delivery.whatsapp) return { status: "not_configured" };
          return toChannelResult(
            await sendWhatsappTemplate(delivery.whatsapp, {
              to: mobileDigits,
              // Same order as {{1}}…{{7}} in the template (README.md).
              values: [
                name,
                title,
                when,
                [platformLabel, venue].filter(Boolean).join(" + "),
                trainer,
                link || "See your portal",
                password || "Not required",
              ],
            }),
          );
        };

        const [email, whatsapp] = await Promise.all([
          sendTheEmail(),
          sendTheWhatsapp(),
        ]);
        if (email.status === "failed" || whatsapp.status === "failed") {
          logger.warn("Invitation not fully sent", {
            participantId: person.id,
            email,
            whatsapp,
          });
        }

        return {
          id: person.id,
          name,
          app: appResult,
          email,
          whatsapp,
          whatsappLink: mobileDigits
            ? `https://wa.me/${mobileDigits}?text=${encodeURIComponent(buildPlainText(details))}`
            : null,
        };
      },
    );

    const foundIds = new Set(personList.map((person) => person.id));
    const notFound: ChannelResult = {
      status: "failed",
      reason: "This participant's profile no longer exists.",
    };
    for (const id of participantIds) {
      if (foundIds.has(id)) continue;
      results.push({
        id,
        name: "Unknown Participant",
        app: notFound,
        email: notFound,
        whatsapp: notFound,
        whatsappLink: null,
      });
    }

    return json({ ok: true, results, missingSettings: delivery.missing });
  } catch (err) {
    logger.error("handleSendTrainingInvitation failed", { err });
    return json({ error: "Failed to send training invitations." }, 500);
  }
}

function toChannelResult(result: SendResult): ChannelResult {
  return result.ok
    ? { status: "sent" }
    : { status: "failed", reason: result.reason };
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
  venue: string;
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
    args.platformLabel ? `Platform: ${args.platformLabel}` : "",
    args.venue ? `Venue: ${args.venue}` : "",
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
  venue: string;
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
        ${args.platformLabel ? `<li><strong>Platform:</strong> ${escapeHtml(args.platformLabel)}</li>` : ""}
        ${args.venue ? `<li><strong>Venue:</strong> ${escapeHtml(args.venue)}</li>` : ""}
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
