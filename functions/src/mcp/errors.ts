export type ToolErrorCode =
  | "invalid_arguments"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "internal";

/** An error whose message is safe to show to the API caller. */
export class ToolError extends Error {
  readonly code: ToolErrorCode;

  constructor(code: ToolErrorCode, message: string) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
}

export function httpStatusForToolError(code: ToolErrorCode): number {
  switch (code) {
    case "invalid_arguments":
      return 400;
    case "forbidden":
      return 403;
    case "not_found":
      return 404;
    case "conflict":
      return 409;
    default:
      return 500;
  }
}
