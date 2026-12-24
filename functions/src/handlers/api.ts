import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import { ToolError, httpStatusForToolError } from "../mcp/errors";
import {
  authenticateRequest,
  bodyTooLarge,
  buildToolContext,
  setApiHeaders,
} from "../mcp/http";
import { describeTool, listToolsFor, runTool } from "../mcp/tools";

const TOOL_PATH = /^\/tools\/([a-z_]{1,64})$/;

/**
 * Plain REST access to the same tool registry the MCP server uses.
 *   GET  /tools          → list the tools this key may call
 *   POST /tools/{name}   → run a tool; JSON body = its arguments
 * Auth: `Authorization: Bearer <api key>`.
 */
export async function handleApi(req: Request, res: Response): Promise<void> {
  setApiHeaders(res);
  const sendError = (status: number, message: string) => {
    res.status(status).json({ error: message });
  };

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  const path = (req.path || "/").replace(/\/+$/, "") || "/";
  const toolMatch = TOOL_PATH.exec(path);
  const isList = path === "/tools";

  if (!isList && !toolMatch) {
    sendError(404, "Not found. Use GET /tools or POST /tools/{name}.");
    return;
  }
  if (isList && req.method !== "GET") {
    res.set("Allow", "GET");
    sendError(405, "Method not allowed. Use GET /tools.");
    return;
  }
  if (toolMatch && req.method !== "POST") {
    res.set("Allow", "POST");
    sendError(405, "Method not allowed. Use POST /tools/{name}.");
    return;
  }
  if (bodyTooLarge(req)) {
    sendError(413, "Request body too large.");
    return;
  }

  try {
    const principal = await authenticateRequest(req, res, 1, sendError);
    if (!principal) return;

    if (isList) {
      res.status(200).json({ tools: listToolsFor(principal).map(describeTool) });
      return;
    }

    const hasBody = (req.rawBody?.length ?? 0) > 0;
    if (hasBody && !req.is("application/json")) {
      sendError(415, "Content-Type must be application/json.");
      return;
    }
    const args: unknown = hasBody ? req.body : {};
    const result = await runTool(buildToolContext(principal, "rest"), toolMatch![1], args);
    res.status(200).json({ result });
  } catch (err) {
    if (err instanceof ToolError) {
      sendError(httpStatusForToolError(err.code), err.message);
      return;
    }
    logger.error("api handler failed", {
      error: err instanceof Error ? err.message : "unknown error",
    });
    sendError(500, "The request could not be completed.");
  }
}
