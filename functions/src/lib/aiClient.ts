import * as logger from "firebase-functions/logger";
import type { createAdminClient } from "../firebaseAdmin";
import { readAiKey, saveAiKey } from "./aiKeys";
import { callAnthropic, DEFAULT_ANTHROPIC_MODEL } from "./anthropicClient";

type AdminClient = ReturnType<typeof createAdminClient>;

export type PlatformAiConfig = {
  provider: string;
  model: string;
  apiKey: string;
  systemPrompt: string;
  platformOrgId: string;
};

const MODEL_NAME_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;
const AI_REQUEST_TIMEOUT_MS = 120_000;

export async function resolvePlatformAiConfig(
  admin: AdminClient,
): Promise<{ config?: PlatformAiConfig; error?: string; status?: number }> {
  const { data: platformOrg } = await admin
    .from("organizations")
    .select("id")
    .eq("type", "platform")
    .limit(1)
    .maybeSingle();

  if (!platformOrg?.id) {
    return { error: "Platform organization not found.", status: 500 };
  }

  const [{ data: settings }, { data: activeProvider }] = await Promise.all([
    admin
      .from("company_settings")
      .select("ai_enabled, ai_provider, ai_model, ai_api_key, ai_system_prompt")
      .eq("org_id", platformOrg.id)
      .maybeSingle(),
    admin
      .from("company_ai_providers")
      .select("id, provider, model_name, key_version, api_key")
      .eq("org_id", platformOrg.id)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  // An active provider means AI is on. ai_enabled only repeats that, and a save
  // from a settings page opened earlier can write an old value over it.
  if (!activeProvider && !settings?.ai_enabled) {
    return {
      error: "AI is off. Set a provider to Active in Company Setting → AI Setting.",
      status: 400,
    };
  }

  const provider = String(
    activeProvider?.provider || settings?.ai_provider || "openai",
  )
    .toLowerCase()
    .trim();
  const isAnthropic = provider === "anthropic" || provider === "claude";
  const model = String(
    activeProvider?.model_name ||
      settings?.ai_model ||
      (isAnthropic ? DEFAULT_ANTHROPIC_MODEL : "gpt-4o-mini"),
  ).trim();
  const apiKey = (await providerKey(activeProvider)) || String(settings?.ai_api_key ?? "").trim();

  if (!apiKey) {
    return {
      error:
        "AI API key is missing. Set an active provider in Company Setting → AI Setting.",
      status: 400,
    };
  }

  return {
    config: {
      provider,
      model,
      apiKey,
      systemPrompt: String(settings?.ai_system_prompt ?? "").trim(),
      platformOrgId: String(platformOrg.id),
    },
  };
}

async function providerKey(row: Record<string, unknown> | null): Promise<string> {
  if (!row) return "";
  if (row.key_version) return (await readAiKey(String(row.key_version))).trim();
  // Saved before the keys were in Secret Manager: use it, and move it there.
  const key = String(row.api_key ?? "").trim();
  if (key) {
    await saveAiKey(String(row.id), String(row.api_key), { fromRow: true }).catch((err) =>
      logger.error("The AI key could not be moved to Secret Manager", {
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
  return key;
}

function chatCompletionsEndpoint(provider: string): string {
  switch (provider) {
    case "deepseek":
      return "https://api.deepseek.com/chat/completions";
    case "groq":
      return "https://api.groq.com/openai/v1/chat/completions";
    case "mistral":
      return "https://api.mistral.ai/v1/chat/completions";
    case "perplexity":
      return "https://api.perplexity.ai/chat/completions";
    case "openrouter":
      return "https://openrouter.ai/api/v1/chat/completions";
    case "together":
    case "together_ai":
      return "https://api.together.xyz/v1/chat/completions";
    default:
      return "https://api.openai.com/v1/chat/completions";
  }
}

function normalizeChatModel(provider: string, model: string): string {
  const trimmed = model.trim();
  if (provider === "deepseek") {
    const lower = trimmed.toLowerCase();
    if (lower.includes("reasoner") || lower.includes("r1")) {
      return "deepseek-reasoner";
    }
    return "deepseek-chat";
  }
  return trimmed || "gpt-4o-mini";
}

function supportsJsonObjectFormat(provider: string, model: string): boolean {
  if (provider === "perplexity") return false;
  if (provider === "deepseek" && model === "deepseek-reasoner") return false;
  return true;
}

export async function generateAiJson(args: {
  provider: string;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<string> {
  if (args.provider === "cohere") {
    throw new Error(
      "cohere is not supported yet. Use Anthropic, OpenAI, Gemini, DeepSeek, Groq, or Mistral.",
    );
  }
  if (args.provider === "anthropic" || args.provider === "claude") {
    if (args.model && !MODEL_NAME_RE.test(args.model)) {
      throw new Error("Invalid Anthropic model name configured.");
    }
    return callAnthropic(args);
  }
  if (args.provider === "gemini" || args.provider === "google") {
    return callGemini(args);
  }
  return callOpenAICompatible(args);
}

async function safeParseResponseJson(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, any>;
  } catch {
    return { _rawText: text.slice(0, 300) };
  }
}

async function callOpenAICompatible(args: {
  provider: string;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<string> {
  const endpoint = chatCompletionsEndpoint(args.provider);
  const model = normalizeChatModel(args.provider, args.model);
  if (!MODEL_NAME_RE.test(model)) {
    throw new Error("Invalid AI model name configured.");
  }

  const payload: Record<string, unknown> = {
    model,
    temperature: args.temperature ?? 0.2,
    messages: [
      { role: "system", content: args.systemPrompt },
      { role: "user", content: args.userPrompt },
    ],
  };
  if (supportsJsonObjectFormat(args.provider, model)) {
    payload.response_format = { type: "json_object" };
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
  });

  const data = await safeParseResponseJson(res);
  if (!res.ok) {
    logger.error("AI upstream error", {
      provider: args.provider,
      model,
      status: res.status,
      detail: data?.error?.message || data?._rawText,
    });
    const rawMsg =
      typeof data?.error?.message === "string" && data.error.message.trim()
        ? data.error.message.trim()
        : `${args.provider} request failed (HTTP ${res.status})`;
    throw new Error(rawMsg);
  }

  return String(data?.choices?.[0]?.message?.content ?? "");
}

async function callGemini(args: {
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<string> {
  const model = (args.model || "gemini-2.5-flash").trim();
  if (!MODEL_NAME_RE.test(model)) {
    throw new Error("Invalid Gemini model name configured.");
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": args.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: args.systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: args.userPrompt }] }],
      generationConfig: {
        temperature: args.temperature ?? 0.2,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
  });

  const data = await safeParseResponseJson(res);
  if (!res.ok) {
    logger.error("Gemini upstream error", {
      model,
      status: res.status,
      detail: data?.error?.message || data?._rawText,
    });
    const rawMsg =
      typeof data?.error?.message === "string" && data.error.message.trim()
        ? data.error.message.trim()
        : `Gemini request failed (HTTP ${res.status})`;
    throw new Error(rawMsg);
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts.map((p: { text?: string }) => p.text || "").join("");
}

export function parseJsonObjectFromAi<T = Record<string, unknown>>(
  raw: string,
): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("AI returned invalid JSON.");
    }
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    } catch {
      throw new Error("AI returned malformed JSON.");
    }
  }
}
