import Anthropic from "@anthropic-ai/sdk";
import * as logger from "firebase-functions/logger";

/** Used when Company Setting → AI Setting names Anthropic without a model. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

const ANTHROPIC_TIMEOUT_MS = 120_000;
const ANTHROPIC_MAX_TOKENS = 32_000;

/**
 * One JSON-producing Claude request. Sampling parameters (temperature) are
 * deliberately not sent: current Claude models reject non-default values.
 * The response is streamed so long outputs (presentations, question papers)
 * do not hit an HTTP timeout, and the SDK assembles the final message.
 */
export async function callAnthropic(args: {
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const model = (args.model || DEFAULT_ANTHROPIC_MODEL).trim();
  const client = new Anthropic({
    apiKey: args.apiKey,
    timeout: ANTHROPIC_TIMEOUT_MS,
  });

  try {
    const message = await client.messages
      .stream({
        model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        system: `${args.systemPrompt}\n\nRespond with a single valid JSON object only. No markdown fences, no text before or after the JSON.`,
        messages: [{ role: "user", content: args.userPrompt }],
      })
      .finalMessage();

    if (message.stop_reason === "refusal") {
      throw new Error("Claude declined this request.");
    }
    if (message.stop_reason === "max_tokens") {
      throw new Error(
        "Claude's answer was cut off before it finished. Ask for less content in one request.",
      );
    }

    return message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      logger.error("Anthropic auth error", { model });
      throw new Error(
        "Anthropic API key is invalid. Update it in Company Setting → AI Setting.",
      );
    }
    if (error instanceof Anthropic.NotFoundError) {
      logger.error("Anthropic model not found", { model });
      throw new Error(`Anthropic model "${model}" was not found.`);
    }
    if (error instanceof Anthropic.RateLimitError) {
      logger.error("Anthropic rate limit", { model });
      throw new Error("Anthropic rate limit reached. Try again in a minute.");
    }
    if (error instanceof Anthropic.APIError) {
      logger.error("Anthropic upstream error", {
        model,
        status: error.status,
        detail: error.message,
      });
      throw new Error(
        error.message || `anthropic request failed (HTTP ${error.status})`,
      );
    }
    throw error;
  }
}
