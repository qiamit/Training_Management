import { ToolError } from "./errors";

export const ID_PATTERN_SOURCE = "^[A-Za-z0-9_-]{1,128}$";
export const ID_PATTERN = new RegExp(ID_PATTERN_SOURCE);

export type PropertySchema =
  | {
      type: "string";
      description: string;
      minLength?: number;
      maxLength?: number;
      pattern?: string;
      enum?: readonly string[];
    }
  | {
      type: "integer";
      description: string;
      minimum?: number;
      maximum?: number;
      default?: number;
    }
  | { type: "boolean"; description: string; default?: boolean };

export type InputSchema = {
  type: "object";
  properties: Record<string, PropertySchema>;
  required?: string[];
  additionalProperties: false;
};

export type Args = Record<string, string | number | boolean | undefined>;

/**
 * Hand-written validator for the small JSON Schema subset the tools use.
 * Rejects unknown properties, wrong types, out-of-range numbers, strings that
 * break length / pattern / enum, and control characters.
 */
export function validateArguments(schema: InputSchema, raw: unknown): Args {
  const input = raw === undefined || raw === null ? {} : raw;
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new ToolError("invalid_arguments", "Arguments must be a JSON object.");
  }
  const source = input as Record<string, unknown>;
  const out: Args = {};

  for (const key of Object.keys(source)) {
    if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) {
      throw new ToolError("invalid_arguments", `Unknown argument "${key.slice(0, 64)}".`);
    }
  }
  for (const key of schema.required ?? []) {
    if (source[key] === undefined || source[key] === null) {
      throw new ToolError("invalid_arguments", `Missing required argument "${key}".`);
    }
  }

  for (const [key, prop] of Object.entries(schema.properties)) {
    const value = source[key];
    if (value === undefined || value === null) continue;

    if (prop.type === "string") {
      if (typeof value !== "string") {
        throw new ToolError("invalid_arguments", `"${key}" must be a string.`);
      }
      const min = prop.minLength ?? 0;
      const max = prop.maxLength ?? 2000;
      if (value.length < min || value.length > max) {
        throw new ToolError(
          "invalid_arguments",
          `"${key}" must be between ${min} and ${max} characters long.`,
        );
      }
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
        throw new ToolError("invalid_arguments", `"${key}" contains control characters.`);
      }
      if (prop.enum && !prop.enum.includes(value)) {
        throw new ToolError(
          "invalid_arguments",
          `"${key}" must be one of: ${prop.enum.join(", ")}.`,
        );
      }
      if (prop.pattern && !new RegExp(prop.pattern).test(value)) {
        throw new ToolError("invalid_arguments", `"${key}" has an invalid format.`);
      }
      out[key] = value;
    } else if (prop.type === "integer") {
      if (typeof value !== "number" || !Number.isInteger(value)) {
        throw new ToolError("invalid_arguments", `"${key}" must be an integer.`);
      }
      if (
        (prop.minimum !== undefined && value < prop.minimum) ||
        (prop.maximum !== undefined && value > prop.maximum)
      ) {
        throw new ToolError(
          "invalid_arguments",
          `"${key}" must be between ${prop.minimum ?? "-∞"} and ${prop.maximum ?? "∞"}.`,
        );
      }
      out[key] = value;
    } else {
      if (typeof value !== "boolean") {
        throw new ToolError("invalid_arguments", `"${key}" must be true or false.`);
      }
      out[key] = value;
    }
  }
  return out;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
