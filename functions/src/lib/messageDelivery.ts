import { defineSecret } from "firebase-functions/params";

// A secret only reaches a function that lists it, so every function that sends
// messages must pass `messageDeliverySecrets` in its options (see index.ts).
const resendApiKey = defineSecret("RESEND_API_KEY");
const inviteFromEmail = defineSecret("INVITE_FROM_EMAIL");
const whatsappAccessToken = defineSecret("WHATSAPP_ACCESS_TOKEN");
const whatsappPhoneNumberId = defineSecret("WHATSAPP_PHONE_NUMBER_ID");

export const messageDeliverySecrets = [
  resendApiKey,
  inviteFromEmail,
  whatsappAccessToken,
  whatsappPhoneNumberId,
];

export type EmailConfig = { apiKey: string; from: string };
export type WhatsappConfig = {
  token: string;
  phoneNumberId: string;
  graphVersion: string;
  templateName: string;
  templateLanguage: string;
};

export type DeliveryConfig = {
  email: EmailConfig | null;
  whatsapp: WhatsappConfig | null;
  /** Names of the settings still missing, per channel. */
  missing: { email: string[]; whatsapp: string[] };
};

export type SendResult = { ok: true } | { ok: false; reason: string };

/**
 * Firebase will not deploy a function until each of its secrets has a value,
 * so a channel that is not in use yet is deployed with the value "not-set".
 */
function configured(raw: string): string {
  const value = raw.trim();
  return value.toLowerCase() === "not-set" ? "" : value;
}

export function readDeliveryConfig(): DeliveryConfig {
  const values = {
    RESEND_API_KEY: configured(resendApiKey.value()),
    INVITE_FROM_EMAIL: configured(inviteFromEmail.value()),
    WHATSAPP_ACCESS_TOKEN: configured(whatsappAccessToken.value()),
    WHATSAPP_PHONE_NUMBER_ID: configured(whatsappPhoneNumberId.value()),
  };
  const missingOf = (names: Array<keyof typeof values>) =>
    names.filter((name) => !values[name]);
  const missing = {
    email: missingOf(["RESEND_API_KEY", "INVITE_FROM_EMAIL"]),
    whatsapp: missingOf(["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]),
  };
  return {
    email: missing.email.length
      ? null
      : { apiKey: values.RESEND_API_KEY, from: values.INVITE_FROM_EMAIL },
    whatsapp: missing.whatsapp.length
      ? null
      : {
          token: values.WHATSAPP_ACCESS_TOKEN,
          phoneNumberId: values.WHATSAPP_PHONE_NUMBER_ID,
          graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v25.0",
          templateName:
            process.env.WHATSAPP_TEMPLATE_NAME || "training_invitation",
          templateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en",
        },
    missing,
  };
}

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
const MAX_WAIT_MS = 5_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ApiReply = { ok: boolean; status: number; body: Record<string, any> };

/** POSTs JSON, waiting and trying again only while the provider says "too fast". */
async function postJson(
  url: string,
  headers: Record<string, string>,
  payload: unknown,
  isRateLimited: (reply: ApiReply) => boolean,
): Promise<ApiReply> {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await res.text();
    let body: Record<string, any> = {};
    try {
      body = (JSON.parse(text) as Record<string, any>) ?? {};
    } catch {
      /* not JSON: the status alone decides */
    }
    const reply = { ok: res.ok, status: res.status, body };
    if (reply.ok || attempt >= MAX_ATTEMPTS || !isRateLimited(reply)) {
      return reply;
    }
    const retryAfterMs = Number(res.headers.get("retry-after")) * 1000;
    await sleep(Math.min(retryAfterMs || attempt * 1000, MAX_WAIT_MS));
  }
}

export async function sendEmail(
  config: EmailConfig,
  message: { to: string; subject: string; html: string; idempotencyKey: string },
): Promise<SendResult> {
  try {
    const reply = await postJson(
      "https://api.resend.com/emails",
      {
        Authorization: `Bearer ${config.apiKey}`,
        "Idempotency-Key": message.idempotencyKey,
      },
      {
        from: config.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
      },
      (r) => r.status === 429 && !/quota/.test(String(r.body.name)),
    );
    if (reply.ok) return { ok: true };
    return { ok: false, reason: emailFailureReason(reply) };
  } catch {
    return { ok: false, reason: "The email service did not respond." };
  }
}

function emailFailureReason({ status, body }: ApiReply): string {
  if (/quota/.test(String(body.name))) {
    return "The email plan's sending limit has been reached.";
  }
  if (status === 401) return "The email key is not valid.";
  if (status === 403) {
    return "The email service refused the sender. Check that the key is active and the sender's domain is verified.";
  }
  if (status === 429) return "The email service is busy. Try again shortly.";
  const detail = typeof body.message === "string" ? body.message : "";
  return detail.slice(0, 200) || `The email service returned error ${status}.`;
}

/**
 * WhatsApp delivers a business's first message to a person only when it uses
 * an approved template; free text works just inside the 24 hours after that
 * person last wrote. Invitations are first messages, so they always use the
 * template. Its wording is in README.md, with the values in this same order.
 */
export async function sendWhatsappTemplate(
  config: WhatsappConfig,
  message: { to: string; values: string[] },
): Promise<SendResult> {
  try {
    const reply = await postJson(
      `https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`,
      { Authorization: `Bearer ${config.token}` },
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: message.to,
        type: "template",
        template: {
          name: config.templateName,
          language: { code: config.templateLanguage },
          components: [
            {
              type: "body",
              parameters: message.values.map((value) => ({
                type: "text",
                // Template values may not hold line breaks or be empty.
                text: value.replace(/\s+/g, " ").trim() || "-",
              })),
            },
          ],
        },
      },
      (r) =>
        r.status === 429 || [80007, 130429].includes(Number(r.body.error?.code)),
    );
    if (reply.ok) return { ok: true };
    return { ok: false, reason: whatsappFailureReason(config, reply) };
  } catch {
    return { ok: false, reason: "WhatsApp did not respond." };
  }
}

function whatsappFailureReason(
  config: WhatsappConfig,
  { status, body }: ApiReply,
): string {
  const code = Number(body.error?.code);
  if (code === 190 || status === 401) {
    return "The WhatsApp access token is invalid or has expired.";
  }
  if (code === 132001) {
    return `The WhatsApp template "${config.templateName}" (${config.templateLanguage}) does not exist or is not approved.`;
  }
  if (code === 132000) {
    return `The WhatsApp template "${config.templateName}" expects a different number of values.`;
  }
  const detail =
    typeof body.error?.message === "string" ? body.error.message : "";
  return detail.slice(0, 200) || `WhatsApp returned error ${status}.`;
}

/** Runs `task` over `items`, at most `limit` at a time, keeping their order. */
export async function mapLimited<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}
