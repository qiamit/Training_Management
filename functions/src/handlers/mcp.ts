import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  authenticateRequest,
  bodyTooLarge,
  buildToolContext,
  setApiHeaders,
} from "../mcp/http";
import { countMessages, dispatchJsonRpc } from "../mcp/jsonrpc";

function rpcErrorBody(code: number, message: string) {
  return { jsonrpc: "2.0", id: null, error: { code, message } };
}

/**
 * MCP server — Streamable HTTP transport, stateless JSON response mode.
 * POST a JSON-RPC 2.0 message (or batch) with `Authorization: Bearer <api key>`.
 */
export async function handleMcp(req: Request, res: Response): Promise<void> {
  setApiHeaders(res);

  if (req.method === "OPTIONS") {
    // Browser preflights are answered by the function's CORS allow-list.
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    // No server-initiated SSE stream and no sessions to delete.
    res.set("Allow", "POST");
    res.status(405).json(rpcErrorBody(-32600, "Method not allowed. Use POST."));
    return;
  }
  if (bodyTooLarge(req)) {
    res.status(413).json(rpcErrorBody(-32600, "Request body too large."));
    return;
  }
  if (!req.is("application/json")) {
    res.status(415).json(rpcErrorBody(-32700, "Content-Type must be application/json."));
    return;
  }

  try {
    const body: unknown = req.body;
    const principal = await authenticateRequest(req, res, countMessages(body), (status, message) => {
      res.status(status).json(rpcErrorBody(-32001, message));
    });
    if (!principal) return;

    const outcome = await dispatchJsonRpc(buildToolContext(principal, "mcp"), body);
    if (outcome.body === null) {
      res.status(202).send("");
      return;
    }
    res.status(outcome.status).json(outcome.body);
  } catch (err) {
    logger.error("mcp handler failed", {
      error: err instanceof Error ? err.message : "unknown error",
    });
    res.status(500).json(rpcErrorBody(-32603, "Internal error"));
  }
}
