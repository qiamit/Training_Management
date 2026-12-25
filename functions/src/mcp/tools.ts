import { SCAN_CAP, type DataLayer, type Filter, type Row } from "./data";
import { ToolError } from "./errors";
import type { ApiPrincipal, ApiScope } from "./keys";
import { sessionMovedToDay } from "../lib/sessionDay";
import {
  ID_PATTERN,
  ID_PATTERN_SOURCE,
  isCalendarDate,
  validateArguments,
  type Args,
  type InputSchema,
  type PropertySchema,
} from "./validate";

export const AUDIT_COLLECTION = "api_audit_log";

export type ToolContext = {
  data: DataLayer;
  principal: ApiPrincipal;
  transport: "mcp" | "rest" | "assistant";
  /** Server-side logging hook; must never receive keys or auth headers. */
  logError?: (message: string, details: Record<string, unknown>) => void;
};

export type ToolAnnotations = {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
};

export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  inputSchema: InputSchema;
  annotations: ToolAnnotations;
  /** Argument holding the id of the record a write tool changes (for the audit log). */
  targetArg?: string;
  handler: (ctx: ToolContext, args: Args) => Promise<Row>;
};

// ---------------------------------------------------------------------------
// Schema helpers
// ---------------------------------------------------------------------------
const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

function idProp(description: string): PropertySchema {
  return { type: "string", description, pattern: ID_PATTERN_SOURCE, minLength: 1, maxLength: 128 };
}

const limitProp: PropertySchema = {
  type: "integer",
  description: "Maximum number of records to return (default 25, maximum 100).",
  minimum: 1,
  maximum: 100,
  default: 25,
};

const dateProp = (description: string): PropertySchema => ({
  type: "string",
  description,
  pattern: "^\\d{4}-\\d{2}-\\d{2}$",
  minLength: 10,
  maxLength: 10,
});

function schema(
  properties: Record<string, PropertySchema>,
  required: string[] = [],
): InputSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

const REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "hold",
  "scheduled",
  "completed",
] as const;
const PAYMENT_STATUSES = ["pending", "link_sent", "paid", "waived"] as const;
const INVOICE_STATUSES = ["draft", "sent", "paid", "void"] as const;
const PROGRAMME_STATUSES = ["draft", "published", "archived"] as const;
const SESSION_STATUSES = ["scheduled", "in_progress", "completed", "cancelled"] as const;
const EVALUATION_STATUSES = [
  "pending_send",
  "link_sent",
  "in_progress",
  "submitted",
  "evaluated",
] as const;
const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
const TRAINER_ROLES = ["trainer", "super_admin", "employee"];

// ---------------------------------------------------------------------------
// Field allow-lists — only these fields ever leave the server.
// Deliberately absent: api keys, AI provider keys, meeting_password,
// evaluation questions / answers (answer keys), answer-sheet and
// question-paper notes, storage paths and download URLs.
// ---------------------------------------------------------------------------
const PROFILE_FIELDS = [
  "id",
  "full_name",
  "email",
  "role",
  "org_id",
  "approval_status",
  "is_active",
  "designation",
  "department",
  "employee_code",
  "mobile",
  "city",
  "state",
  "country",
  "created_at",
];
const ORG_FIELDS = [
  "id",
  "name",
  "type",
  "status",
  "industry",
  "employee_count",
  "iso_accreditations",
  "city",
  "state",
  "country",
  "contact_person_name",
  "contact_email",
  "contact_phone",
  "gst_number",
  "created_at",
  "updated_at",
];
const PROGRAMME_FIELDS = [
  "id",
  "title",
  "status",
  "category",
  "duration_hours",
  "price_cents",
  "delivery_mode",
  "submitted_by_org_id",
  "created_at",
  "updated_at",
];
const REQUEST_FIELDS = [
  "id",
  "training_code",
  "title",
  "message",
  "status",
  "org_id",
  "programme_id",
  "preferred_date",
  "requested_by",
  "employee_ids",
  "trainer_id",
  "training_date",
  "session_id",
  "invitation_sent_at",
  "created_at",
  "updated_at",
];
const SESSION_FIELDS = [
  "id",
  "programme_id",
  "title",
  "starts_at",
  "ends_at",
  "location",
  "status",
  "org_id",
  "trainer_id",
  "capacity",
  "mode",
  "notes",
  "meeting_platform",
  "meeting_link",
  "meeting_started_at",
  "meeting_ended_at",
  "created_at",
  "updated_at",
];
const PAYMENT_FIELDS = [
  "id",
  "training_request_id",
  "user_id",
  "amount_cents",
  "currency",
  "payment_status",
  "payment_link",
  "payment_link_sent_at",
  "notes",
  "created_at",
  "updated_at",
];
const INVOICE_FIELDS = [
  "id",
  "invoice_number",
  "org_id",
  "user_id",
  "training_request_id",
  "amount_cents",
  "currency",
  "status",
  "issued_at",
  "due_at",
  "notes",
  "created_at",
];
const EVALUATION_FIELDS = [
  "id",
  "training_request_id",
  "session_id",
  "programme_id",
  "user_id",
  "status",
  "score",
  "max_score",
  "passed",
  "evaluator_notes",
  "evaluated_at",
  "link_sent_at",
  "submitted_at",
  "effectiveness_rating",
  "effectiveness_notes",
  "created_at",
];
const CERTIFICATE_FIELDS = [
  "id",
  "user_id",
  "training_request_id",
  "programme_id",
  "session_id",
  "title",
  "issued_at",
  "created_at",
];

function pick(row: Row, fields: string[]): Row {
  const out: Row = {};
  for (const f of fields) {
    if (row[f] !== undefined) out[f] = row[f];
  }
  return out;
}

function truncate(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function safeId(value: unknown): string | null {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : null;
}

function limitOf(args: Args): number {
  return typeof args.limit === "number" ? args.limit : 25;
}

function listResult(key: string, rows: Row[], limit: number): Row {
  return { count: rows.length, limit, [key]: rows };
}

function countBy(rows: Row[], field: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const k = typeof row[field] === "string" && row[field] ? String(row[field]) : "unknown";
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function sumBy(rows: Row[], groupField: string, amountField: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const k =
      typeof row[groupField] === "string" && row[groupField] ? String(row[groupField]) : "unknown";
    out[k] = (out[k] ?? 0) + num(row[amountField]);
  }
  return out;
}

async function simpleList(
  ctx: ToolContext,
  collection: string,
  fields: string[],
  filters: Filter[],
  orderBy: { field: string; direction: "asc" | "desc" },
  limit: number,
): Promise<Row[]> {
  const rows = await ctx.data.list(collection, { filters, orderBy, limit });
  return rows.map((r) => pick(r, fields));
}

async function requireRow(
  ctx: ToolContext,
  collection: string,
  id: string,
  label: string,
): Promise<Row> {
  const row = await ctx.data.get(collection, id);
  if (!row) throw new ToolError("not_found", `${label} "${id}" was not found.`);
  return row;
}

function profileBrief(row: Row | null | undefined): Row | null {
  if (!row) return null;
  return pick(row, ["id", "full_name", "email", "role", "org_id"]);
}

// ---------------------------------------------------------------------------
// Read tools
// ---------------------------------------------------------------------------
const readTools: ToolDefinition[] = [
  {
    name: "whoami",
    title: "Who am I",
    description:
      "Returns the identity this API key acts as (a Quality International super admin), the key's name and its scopes. Call this first to confirm the connection works and whether write tools are available.",
    scope: "read",
    inputSchema: schema({}),
    annotations: READ_ONLY,
    async handler(ctx) {
      const p = ctx.principal;
      return {
        platform: "Quality International training management (QICTPL)",
        acts_as: { user_id: p.userId, full_name: p.userName, email: p.userEmail, role: p.userRole },
        api_key: { id: p.keyId, name: p.keyName, scopes: p.scopes },
        notes:
          "All money amounts are integers in the smallest currency unit (paise for INR): 150000 = ₹1,500.00.",
      };
    },
  },
  {
    name: "list_programmes",
    title: "List training programmes",
    description:
      "Lists training programmes (the course catalogue), newest first. Optionally filter by status: draft, published or archived. Returns id, title, status, category, duration, price_cents and delivery mode. Use get_programme for the full description.",
    scope: "read",
    inputSchema: schema({
      status: { type: "string", description: "Only programmes with this status.", enum: PROGRAMME_STATUSES },
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const filters: Filter[] = [];
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      const limit = limitOf(args);
      const rows = await ctx.data.list("training_programmes", {
        filters,
        orderBy: { field: "created_at", direction: "desc" },
        limit,
      });
      return listResult(
        "programmes",
        rows.map((r) => ({ ...pick(r, PROGRAMME_FIELDS), description: truncate(r.description, 300) })),
        limit,
      );
    },
  },
  {
    name: "get_programme",
    title: "Get a training programme",
    description:
      "Returns one training programme by id with its full description, the training matter outline (truncated) and a list of attached material files (names and categories only — file contents, question papers and answer sheets are not exposed).",
    scope: "read",
    inputSchema: schema({ programme_id: idProp("Id of the training programme.") }, ["programme_id"]),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const id = String(args.programme_id);
      const row = await requireRow(ctx, "training_programmes", id, "Programme");
      const assets = await ctx.data.list("programme_training_assets", {
        filters: [{ field: "programme_id", op: "==", value: id }],
        orderBy: { field: "created_at", direction: "desc" },
        limit: 100,
      });
      return {
        programme: {
          ...pick(row, PROGRAMME_FIELDS),
          description: truncate(row.description, 8000),
          training_matter: truncate(row.training_matter, 4000),
          submission_notes: truncate(row.submission_notes, 1000),
        },
        materials: assets.map((a) =>
          pick(a, ["id", "category", "source_type", "file_name", "created_at"]),
        ),
      };
    },
  },
  {
    name: "list_organizations",
    title: "List client organizations",
    description:
      "Lists organizations (client companies whose employees take training), newest first. Optionally filter by status (for example active or inactive). Returns contact details, industry, location and GST number.",
    scope: "read",
    inputSchema: schema({
      status: {
        type: "string",
        description: "Only organizations with this status, e.g. active.",
        minLength: 1,
        maxLength: 40,
        pattern: "^[a-z_]+$",
      },
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const filters: Filter[] = [{ field: "type", op: "==", value: "tenant" }];
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      const limit = limitOf(args);
      return listResult(
        "organizations",
        await simpleList(ctx, "organizations", ORG_FIELDS, filters, { field: "created_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "get_organization",
    title: "Get an organization",
    description:
      "Returns one organization by id with its contact details, its members (org admins and employees, up to 100) and a count of its training requests by status.",
    scope: "read",
    inputSchema: schema({ organization_id: idProp("Id of the organization.") }, ["organization_id"]),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const id = String(args.organization_id);
      const org = await requireRow(ctx, "organizations", id, "Organization");
      const [members, requests] = await Promise.all([
        ctx.data.list("profiles", {
          filters: [{ field: "org_id", op: "==", value: id }],
          orderBy: { field: "full_name", direction: "asc" },
          limit: 100,
        }),
        ctx.data.list("training_requests", {
          filters: [
            { field: "org_id", op: "==", value: id },
            { field: "hidden_from_qi", op: "!=", value: true },
          ],
          limit: SCAN_CAP,
        }),
      ]);
      return {
        organization: { ...pick(org, ORG_FIELDS), address: str(org.address), pin_code: str(org.pin_code) },
        members: members.map((m) => pick(m, PROFILE_FIELDS)),
        training_requests_by_status: countBy(requests, "status"),
      };
    },
  },
  {
    name: "list_individuals",
    title: "List individual learners",
    description:
      "Lists individual learners (people who signed up on their own, not through an organization), newest first. Optionally filter by approval_status: pending (awaiting approval by Quality International), approved or rejected.",
    scope: "read",
    inputSchema: schema({
      approval_status: {
        type: "string",
        description: "Only individuals with this approval status.",
        enum: APPROVAL_STATUSES,
      },
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const filters: Filter[] = [{ field: "role", op: "==", value: "individual" }];
      if (args.approval_status) {
        filters.push({ field: "approval_status", op: "==", value: args.approval_status });
      }
      const limit = limitOf(args);
      return listResult(
        "individuals",
        await simpleList(ctx, "profiles", PROFILE_FIELDS, filters, { field: "created_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "list_trainers",
    title: "List trainers",
    description:
      "Lists people who can be assigned as the trainer of a training: active, approved Quality International staff with role trainer, employee or super_admin. Use an id from this list as trainer_id in assign_trainer_and_date.",
    scope: "read",
    inputSchema: schema({ limit: limitProp }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [
        { field: "role", op: "in", value: TRAINER_ROLES },
        { field: "is_active", op: "==", value: true },
        { field: "approval_status", op: "==", value: "approved" },
      ];
      return listResult(
        "trainers",
        await simpleList(ctx, "profiles", PROFILE_FIELDS, filters, { field: "full_name", direction: "asc" }, limit),
        limit,
      );
    },
  },
  {
    name: "list_training_requests",
    title: "List training requests",
    description:
      "Lists training requests, newest first. A training request is an organization's or individual's request for a programme (or a training assigned by Quality International). Status flow: pending → approved or rejected; approved → hold (awaiting schedule) → scheduled → completed. Filter by status and/or organization_id. Use get_training_request for participants, payments and evaluations.",
    scope: "read",
    inputSchema: schema({
      status: { type: "string", description: "Only requests with this status.", enum: REQUEST_STATUSES },
      organization_id: idProp("Only requests from this organization."),
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [{ field: "hidden_from_qi", op: "!=", value: true }];
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      if (args.organization_id) {
        filters.push({ field: "org_id", op: "==", value: args.organization_id });
      }
      return listResult(
        "training_requests",
        await simpleList(ctx, "training_requests", REQUEST_FIELDS, filters, { field: "created_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "get_training_request",
    title: "Get a training request in full",
    description:
      "Returns one training request by id together with its organization, programme, trainer, participants, linked session and enrollments, per-participant payments with totals by status, invoices, and an evaluation summary (counts by status, pass/fail, average score). Meeting passwords and evaluation questions/answers are never included.",
    scope: "read",
    inputSchema: schema({ request_id: idProp("Id of the training request.") }, ["request_id"]),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const id = String(args.request_id);
      const request = await requireRow(ctx, "training_requests", id, "Training request");
      const orgId = safeId(request.org_id);
      const programmeId = safeId(request.programme_id);
      const sessionId = safeId(request.session_id);
      const participantIds = (Array.isArray(request.employee_ids) ? request.employee_ids : [])
        .map(safeId)
        .filter((v): v is string => v !== null)
        .slice(0, 200);
      const peopleIds = [
        ...participantIds,
        ...[safeId(request.trainer_id), safeId(request.requested_by)].filter(
          (v): v is string => v !== null,
        ),
      ];
      const byRequest: Filter[] = [{ field: "training_request_id", op: "==", value: id }];

      const [org, programme, session, people, payments, invoices, evaluations, enrollments] =
        await Promise.all([
          orgId ? ctx.data.get("organizations", orgId) : null,
          programmeId ? ctx.data.get("training_programmes", programmeId) : null,
          sessionId ? ctx.data.get("training_sessions", sessionId) : null,
          ctx.data.getMany("profiles", peopleIds),
          ctx.data.list("training_participant_payments", { filters: byRequest, limit: 500 }),
          ctx.data.list("invoices", { filters: byRequest, limit: 100 }),
          ctx.data.list("trainee_evaluations", { filters: byRequest, limit: 500 }),
          sessionId
            ? ctx.data.list("enrollments", {
                filters: [{ field: "session_id", op: "==", value: sessionId }],
                limit: 500,
              })
            : Promise.resolve([] as Row[]),
        ]);

      const personById = new Map(people.map((p) => [String(p.id), p]));
      const evaluated = evaluations.filter((e) => e.status === "evaluated");
      const percentages = evaluated
        .filter((e) => num(e.max_score) > 0 && typeof e.score === "number")
        .map((e) => (num(e.score) / num(e.max_score)) * 100);

      return {
        request: pick(request, REQUEST_FIELDS),
        organization: org ? pick(org, ["id", "name", "status", "contact_person_name", "contact_email"]) : null,
        programme: programme ? pick(programme, ["id", "title", "status", "price_cents", "duration_hours"]) : null,
        trainer: profileBrief(personById.get(String(request.trainer_id))),
        requested_by: profileBrief(personById.get(String(request.requested_by))),
        participants: participantIds.map(
          (pid) => profileBrief(personById.get(pid)) ?? { id: pid, missing: true },
        ),
        session: session ? pick(session, SESSION_FIELDS) : null,
        enrollments: {
          count: enrollments.length,
          by_status: countBy(enrollments, "status"),
          items: enrollments.slice(0, 200).map((e) => pick(e, ["id", "user_id", "status", "created_at"])),
        },
        payments: {
          count: payments.length,
          amount_cents_by_status: sumBy(payments, "payment_status", "amount_cents"),
          items: payments.slice(0, 200).map((p) => pick(p, PAYMENT_FIELDS)),
        },
        invoices: invoices.map((i) => pick(i, INVOICE_FIELDS)),
        evaluations: {
          count: evaluations.length,
          by_status: countBy(evaluations, "status"),
          passed: evaluated.filter((e) => e.passed === true).length,
          failed: evaluated.filter((e) => e.passed === false).length,
          average_score_percent:
            percentages.length > 0
              ? Math.round((percentages.reduce((a, b) => a + b, 0) / percentages.length) * 10) / 10
              : null,
        },
      };
    },
  },
  {
    name: "list_sessions",
    title: "List training sessions",
    description:
      "Lists scheduled training sessions (the actual classes), ordered by start time. Set upcoming=true for sessions starting from now on, or give from_date / to_date (YYYY-MM-DD, inclusive) for a date range. Optionally filter by status. Includes the meeting link but never the meeting password.",
    scope: "read",
    inputSchema: schema({
      upcoming: { type: "boolean", description: "If true, only sessions that start now or later.", default: false },
      from_date: dateProp("Only sessions starting on or after this date (YYYY-MM-DD)."),
      to_date: dateProp("Only sessions starting on or before this date (YYYY-MM-DD)."),
      status: { type: "string", description: "Only sessions with this status.", enum: SESSION_STATUSES },
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [];
      for (const key of ["from_date", "to_date"] as const) {
        const v = args[key];
        if (typeof v === "string" && !isCalendarDate(v)) {
          throw new ToolError("invalid_arguments", `"${key}" is not a valid calendar date.`);
        }
      }
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      if (args.upcoming === true) {
        filters.push({ field: "starts_at", op: ">=", value: ctx.data.now() });
      }
      if (typeof args.from_date === "string") {
        filters.push({ field: "starts_at", op: ">=", value: args.from_date });
      }
      if (typeof args.to_date === "string") {
        filters.push({ field: "starts_at", op: "<=", value: `${args.to_date}T23:59:59.999Z` });
      }
      const ranged = filters.some((f) => f.field === "starts_at");
      return listResult(
        "sessions",
        await simpleList(
          ctx,
          "training_sessions",
          SESSION_FIELDS,
          filters,
          { field: "starts_at", direction: ranged ? "asc" : "desc" },
          limit,
        ),
        limit,
      );
    },
  },
  {
    name: "list_payments",
    title: "List participant payments",
    description:
      "Lists per-participant training payments, most recently updated first. Each row is what one participant (or their organization) owes for one training request. payment_status: pending (not yet requested), link_sent (payment link sent, awaiting money), paid, waived. Filter by status and/or request_id. amount_cents is in paise.",
    scope: "read",
    inputSchema: schema({
      status: { type: "string", description: "Only payments with this status.", enum: PAYMENT_STATUSES },
      request_id: idProp("Only payments for this training request."),
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [];
      if (args.status) filters.push({ field: "payment_status", op: "==", value: args.status });
      if (args.request_id) {
        filters.push({ field: "training_request_id", op: "==", value: args.request_id });
      }
      return listResult(
        "payments",
        await simpleList(ctx, "training_participant_payments", PAYMENT_FIELDS, filters, { field: "updated_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "list_invoices",
    title: "List invoices",
    description:
      "Lists invoices, newest first. Status: draft, sent, paid or void. Filter by status and/or organization_id. amount_cents is in paise.",
    scope: "read",
    inputSchema: schema({
      status: { type: "string", description: "Only invoices with this status.", enum: INVOICE_STATUSES },
      organization_id: idProp("Only invoices billed to this organization."),
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [];
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      if (args.organization_id) {
        filters.push({ field: "org_id", op: "==", value: args.organization_id });
      }
      return listResult(
        "invoices",
        await simpleList(ctx, "invoices", INVOICE_FIELDS, filters, { field: "created_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "list_evaluations",
    title: "List trainee evaluations",
    description:
      "Lists trainee evaluations (post-training tests), newest first. Status: pending_send, link_sent, in_progress, submitted (waiting to be marked) or evaluated. Filter by request_id and/or status. Returns scores, pass/fail and effectiveness rating — never the questions, answers or answer key.",
    scope: "read",
    inputSchema: schema({
      request_id: idProp("Only evaluations for this training request."),
      status: { type: "string", description: "Only evaluations with this status.", enum: EVALUATION_STATUSES },
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [];
      if (args.request_id) {
        filters.push({ field: "training_request_id", op: "==", value: args.request_id });
      }
      if (args.status) filters.push({ field: "status", op: "==", value: args.status });
      const rows = await ctx.data.list("trainee_evaluations", {
        filters,
        orderBy: { field: "created_at", direction: "desc" },
        limit,
      });
      return listResult(
        "evaluations",
        rows.map((r) => ({
          ...pick(r, EVALUATION_FIELDS),
          question_count: Array.isArray(r.questions) ? r.questions.length : 0,
        })),
        limit,
      );
    },
  },
  {
    name: "list_certificates",
    title: "List certificates",
    description:
      "Lists issued training certificates, newest first. Optionally filter by the user_id of the learner. Returns title, learner, programme, session and issue date (not the certificate file).",
    scope: "read",
    inputSchema: schema({
      user_id: idProp("Only certificates issued to this user."),
      limit: limitProp,
    }),
    annotations: READ_ONLY,
    async handler(ctx, args) {
      const limit = limitOf(args);
      const filters: Filter[] = [];
      if (args.user_id) filters.push({ field: "user_id", op: "==", value: args.user_id });
      return listResult(
        "certificates",
        await simpleList(ctx, "certificates", CERTIFICATE_FIELDS, filters, { field: "created_at", direction: "desc" }, limit),
        limit,
      );
    },
  },
  {
    name: "dashboard_summary",
    title: "Provider dashboard summary",
    description:
      "One-call overview of the provider's workload: training requests by status, sign-ups awaiting approval by role, participant payment totals by status with the unpaid amount (pending + link_sent), invoice totals by status, upcoming scheduled sessions, evaluations waiting to be marked, programmes by status and the number of client organizations. Amounts are in paise. Each section scans at most 2000 records; `truncated` lists any section that hit that cap.",
    scope: "read",
    inputSchema: schema({}),
    annotations: READ_ONLY,
    async handler(ctx) {
      const all = { limit: SCAN_CAP };
      const [requests, pendingProfiles, payments, invoices, sessions, submitted, programmes, orgs] =
        await Promise.all([
          ctx.data.list("training_requests", all),
          ctx.data.list("profiles", {
            filters: [{ field: "approval_status", op: "==", value: "pending" }],
            limit: SCAN_CAP,
          }),
          ctx.data.list("training_participant_payments", all),
          ctx.data.list("invoices", all),
          ctx.data.list("training_sessions", {
            filters: [
              { field: "status", op: "==", value: "scheduled" },
              { field: "starts_at", op: ">=", value: ctx.data.now() },
            ],
            limit: SCAN_CAP,
          }),
          ctx.data.list("trainee_evaluations", {
            filters: [{ field: "status", op: "==", value: "submitted" }],
            limit: SCAN_CAP,
          }),
          ctx.data.list("training_programmes", all),
          ctx.data.list("organizations", {
            filters: [{ field: "type", op: "==", value: "tenant" }],
            limit: SCAN_CAP,
          }),
        ]);

      const visibleRequests = requests.filter((r) => r.hidden_from_qi !== true);
      const paymentTotals = sumBy(payments, "payment_status", "amount_cents");
      const sections: Record<string, Row[]> = {
        training_requests: requests,
        pending_approvals: pendingProfiles,
        payments,
        invoices,
        upcoming_sessions: sessions,
        evaluations_awaiting_marking: submitted,
        programmes,
        organizations: orgs,
      };

      return {
        generated_at: ctx.data.now(),
        training_requests: { total: visibleRequests.length, by_status: countBy(visibleRequests, "status") },
        pending_approvals: { total: pendingProfiles.length, by_role: countBy(pendingProfiles, "role") },
        payments: {
          count_by_status: countBy(payments, "payment_status"),
          amount_cents_by_status: paymentTotals,
          unpaid_amount_cents: (paymentTotals.pending ?? 0) + (paymentTotals.link_sent ?? 0),
        },
        invoices: {
          count_by_status: countBy(invoices, "status"),
          amount_cents_by_status: sumBy(invoices, "status", "amount_cents"),
        },
        upcoming_sessions: sessions.length,
        evaluations_awaiting_marking: submitted.length,
        programmes_by_status: countBy(programmes, "status"),
        organizations: orgs.length,
        truncated: Object.entries(sections)
          .filter(([, rows]) => rows.length >= SCAN_CAP)
          .map(([name]) => name),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Write tools — each mirrors exactly what the dashboard UI writes.
// ---------------------------------------------------------------------------
const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ["approved", "rejected"],
  approved: ["hold"],
};

const writeTools: ToolDefinition[] = [
  {
    name: "set_training_request_status",
    title: "Approve, reject or hold a training request",
    description:
      "Changes the status of a training request. Only these transitions are allowed: pending → approved, pending → rejected, approved → hold (hold = approved and waiting for a trainer/date). Anything else is refused. The requester sees the new status in their portal. The optional note is stored in the API audit log only (the app has no note field on a request) — use create_notification to tell the requester why.",
    scope: "write",
    inputSchema: schema(
      {
        request_id: idProp("Id of the training request."),
        status: {
          type: "string",
          description: "New status.",
          enum: ["approved", "rejected", "hold"],
        },
        note: {
          type: "string",
          description: "Optional reason, kept in the audit log.",
          maxLength: 500,
        },
      },
      ["request_id", "status"],
    ),
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    targetArg: "request_id",
    async handler(ctx, args) {
      const id = String(args.request_id);
      const next = String(args.status);
      // Same fields as the dashboard's updateRequestStatus(): { status, updated_at }.
      const before = await ctx.data.update("training_requests", id, (current) => {
        const from = typeof current.status === "string" ? current.status : "unknown";
        if (!(STATUS_TRANSITIONS[from] ?? []).includes(next)) {
          throw new ToolError(
            "conflict",
            `Cannot change a "${from}" request to "${next}". Allowed: pending → approved, pending → rejected, approved → hold.`,
          );
        }
        return { status: next, updated_at: ctx.data.now() };
      });
      return {
        request_id: id,
        training_code: str(before.training_code),
        previous_status: before.status ?? null,
        status: next,
      };
    },
  },
  {
    name: "assign_trainer_and_date",
    title: "Assign a trainer and training date",
    description:
      "Sets the trainer and the training date on a training request that is approved, on hold or scheduled (the same edit as the Approved Trainings table). The trainer must come from list_trainers. training_date is a calendar date, YYYY-MM-DD. A request that is still 'approved' moves to 'hold'; 'hold' and 'scheduled' keep their status. This does not send invitations, create a session or mark the training scheduled — staff do that in the dashboard.",
    scope: "write",
    inputSchema: schema(
      {
        request_id: idProp("Id of the training request."),
        trainer_id: idProp("Profile id of the trainer (from list_trainers)."),
        training_date: dateProp("Training date as YYYY-MM-DD."),
      },
      ["request_id", "trainer_id", "training_date"],
    ),
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    targetArg: "request_id",
    async handler(ctx, args) {
      const id = String(args.request_id);
      const trainerId = String(args.trainer_id);
      const date = String(args.training_date);
      if (!isCalendarDate(date)) {
        throw new ToolError("invalid_arguments", '"training_date" is not a valid calendar date.');
      }
      const trainer = await ctx.data.get("profiles", trainerId);
      if (
        !trainer ||
        !TRAINER_ROLES.includes(String(trainer.role)) ||
        trainer.is_active !== true ||
        trainer.approval_status !== "approved"
      ) {
        throw new ToolError(
          "invalid_arguments",
          "trainer_id is not an active, approved trainer. Use list_trainers to find one.",
        );
      }

      // Same fields as the dashboard's updateRequestSchedule():
      // { status, trainer_id, training_date, updated_at }.
      const nextStatusOf = (status: unknown) => (status === "scheduled" ? "scheduled" : "hold");
      const before = await ctx.data.update("training_requests", id, (current) => {
        const status = typeof current.status === "string" ? current.status : "unknown";
        if (!["approved", "hold", "scheduled"].includes(status)) {
          throw new ToolError(
            "conflict",
            `A trainer and date can only be set on an approved, hold or scheduled request (this one is "${status}").`,
          );
        }
        return {
          status: nextStatusOf(status),
          trainer_id: trainerId,
          training_date: date,
          updated_at: ctx.data.now(),
        };
      });
      // Learners of an invited training see the session's date and trainer.
      const sessionId = safeId(before.session_id);
      if (sessionId && (await ctx.data.get("training_sessions", sessionId))) {
        await ctx.data.update("training_sessions", sessionId, (session) => ({
          ...sessionMovedToDay(session, date),
          trainer_id: trainerId,
          updated_at: ctx.data.now(),
        }));
      }
      const nextStatus = nextStatusOf(before.status);
      return {
        request_id: id,
        training_code: str(before.training_code),
        trainer: profileBrief(trainer),
        training_date: date,
        previous_status: before.status ?? null,
        status: nextStatus,
      };
    },
  },
  {
    name: "create_notification",
    title: "Send an in-app notification",
    description:
      "Creates an in-app notification for one user (it appears in their notification bell in the portal). Use it to tell a requester, learner or trainer something, e.g. why a request was rejected. This is visible to a real person and cannot be recalled. It does not send email or SMS.",
    scope: "write",
    inputSchema: schema(
      {
        user_id: idProp("Profile id of the recipient."),
        title: { type: "string", description: "Short headline.", minLength: 1, maxLength: 150 },
        message: { type: "string", description: "Notification text.", minLength: 1, maxLength: 2000 },
      },
      ["user_id", "title", "message"],
    ),
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    targetArg: "user_id",
    async handler(ctx, args) {
      const userId = String(args.user_id);
      await requireRow(ctx, "profiles", userId, "User");
      const id = ctx.data.newId();
      // Same shape the web client stores for a plain notification
      // (insert defaults: kind "general", metadata {}, read_at null).
      await ctx.data.insert("app_notifications", id, {
        id,
        user_id: userId,
        title: String(args.title).trim(),
        body: String(args.message).trim(),
        kind: "general",
        metadata: {},
        read_at: null,
        created_at: ctx.data.now(),
      });
      return { notification_id: id, user_id: userId };
    },
  },
  {
    name: "record_payment_received",
    title: "Record a payment for staff verification",
    description:
      "Records that an organization says it has paid for a training (find the id with list_payments or get_training_request). Billing is per organization: every participant of the same organization on that training request is recorded together (a missing payment row is created with the same amount). The payments move to 'submitted' with the bank/UPI reference and appear in the dashboard's Payment Proofs queue; QI staff then press Verify, which marks them paid and issues the numbered GST invoice. This tool never marks a payment paid by itself, so no payment is ever paid without its invoice. A payment that is already paid is left unchanged; a waived payment and payments of individual learners are refused (they submit proof in their own portal).",
    scope: "write",
    inputSchema: schema(
      {
        payment_id: idProp("Id of the participant payment."),
        reference: {
          type: "string",
          description: "Bank UTR / UPI / cheque reference of the payment.",
          minLength: 1,
          maxLength: 64,
        },
        method: {
          type: "string",
          description: "How the money was paid.",
          enum: ["upi", "neft", "imps", "rtgs", "cheque", "cash", "other"],
        },
        paid_on: dateProp("Date the money was paid, YYYY-MM-DD. Defaults to today (India time)."),
      },
      ["payment_id", "reference", "method"],
    ),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    targetArg: "payment_id",
    handler: recordPaymentReceived,
  },
];

function todayInIndia(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/**
 * Puts an organization's payment for a training into the staff verification
 * queue, exactly as if its org admin had submitted proof. Staff verification
 * in the dashboard (verifyPayerGroup) then issues the GST invoice and marks
 * the rows paid, so the API can never create a paid payment without invoice.
 */
async function recordPaymentReceived(ctx: ToolContext, args: Args): Promise<Row> {
  const { data } = ctx;
  const paymentId = String(args.payment_id);
  const reference = String(args.reference).trim();
  const method = String(args.method);
  const paidOn = typeof args.paid_on === "string" ? args.paid_on : todayInIndia();
  if (!reference) {
    throw new ToolError("invalid_arguments", '"reference" must not be empty.');
  }
  if (!isCalendarDate(paidOn) || paidOn > todayInIndia()) {
    throw new ToolError("invalid_arguments", '"paid_on" must be a valid date that is not in the future.');
  }
  const payment = await requireRow(ctx, "training_participant_payments", paymentId, "Payment");
  if (payment.payment_status === "paid") {
    return { payment_id: paymentId, already_paid: true, payments_recorded: [] };
  }
  if (payment.payment_status === "waived") {
    throw new ToolError("conflict", "This payment is waived; there is nothing to record.");
  }

  const requestId = safeId(payment.training_request_id);
  const payerId = safeId(payment.user_id);
  const request = requestId ? await data.get("training_requests", requestId) : null;
  if (!request || !requestId || !payerId) {
    throw new ToolError("conflict", "This payment is not linked to an existing training request.");
  }

  const participantIds = (Array.isArray(request.employee_ids) ? request.employee_ids : [])
    .map(safeId)
    .filter((v): v is string => v !== null);
  const participants = await data.getMany("profiles", participantIds);
  const payer = participants.find((p) => p.id === payerId);
  const payerOrgId = payer ? safeId(payer.org_id) : null;
  const payerOrg = payerOrgId ? await data.get("organizations", payerOrgId) : null;
  // Only the unambiguous case is automated: an organization's employee, billed
  // through their (tenant) organization. Individual learners all share the
  // "independent" system organization and submit their own proof.
  if (
    !payer ||
    !payerOrgId ||
    !payerOrg ||
    payerOrg.type !== "tenant" ||
    !["org_admin", "org_employee"].includes(String(payer.role))
  ) {
    throw new ToolError(
      "conflict",
      "Only payments of an organization's employees can be recorded through the API. Individual learners submit their payment proof in their own portal.",
    );
  }
  const targetIds = participants
    .filter((p) => p.org_id === payerOrgId)
    .map((p) => String(p.id));

  const existingRows = await data.list("training_participant_payments", {
    filters: [{ field: "training_request_id", op: "==", value: requestId }],
    limit: SCAN_CAP,
  });
  const existingByUser = new Map<string, Row>();
  for (const row of existingRows) {
    if (typeof row.user_id === "string") existingByUser.set(row.user_id, row);
  }
  existingByUser.set(payerId, payment);

  const sourceAmount = num(payment.amount_cents);
  const proof = {
    payment_status: "submitted",
    payment_reference: reference,
    payment_method: method,
    paid_on: paidOn,
    proof_storage_path: null,
    proof_submitted_by: ctx.principal.userId,
  };
  const recorded: string[] = [];
  const created: string[] = [];
  let totalCents = 0;

  for (const userId of targetIds) {
    const existing = existingByUser.get(userId);
    const now = data.now();
    if (existing && typeof existing.id === "string") {
      // Paid and waived rows stay as they are.
      if (existing.payment_status === "paid" || existing.payment_status === "waived") continue;
      const amount = num(existing.amount_cents) > 0 ? num(existing.amount_cents) : sourceAmount;
      if (amount <= 0) continue;
      await data.update("training_participant_payments", existing.id, {
        ...proof,
        amount_cents: amount,
        proof_submitted_at: now,
        updated_at: now,
      });
      recorded.push(existing.id);
      totalCents += amount;
    } else if (sourceAmount > 0) {
      const id = data.newId();
      await data.insert("training_participant_payments", id, {
        id,
        training_request_id: requestId,
        user_id: userId,
        amount_cents: sourceAmount,
        currency: "INR",
        ...proof,
        proof_submitted_at: now,
        created_at: now,
        updated_at: now,
      });
      recorded.push(id);
      created.push(id);
      totalCents += sourceAmount;
    }
  }
  if (recorded.length === 0) {
    throw new ToolError("conflict", "There is no charge awaiting payment for this organization on this training.");
  }

  return {
    payment_id: paymentId,
    already_paid: false,
    training_request_id: requestId,
    payments_recorded: recorded,
    payments_created: created,
    total_amount_cents_before_tax: totalCents,
    status: "submitted",
    next_step:
      "QI staff verify this payment in the dashboard (Payment Proofs); verifying marks it paid and issues the GST invoice.",
  };
}

// ---------------------------------------------------------------------------
// Registry + execution
// ---------------------------------------------------------------------------
export const TOOLS: ToolDefinition[] = [...readTools, ...writeTools];

const TOOLS_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** Public description of a tool, as returned by MCP `tools/list` and `GET /tools`. */
export function describeTool(tool: ToolDefinition): Row {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: { title: tool.title, ...tool.annotations },
  };
}

/** Tools the principal's scopes allow it to call. */
export function listToolsFor(principal: ApiPrincipal): ToolDefinition[] {
  return TOOLS.filter((t) => principal.scopes.includes(t.scope));
}

function redactForAudit(args: Args): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue;
    out[k] = typeof v === "string" && v.length > 500 ? `${v.slice(0, 500)}…` : v;
  }
  return out;
}

async function recordAudit(
  ctx: ToolContext,
  tool: ToolDefinition,
  args: Args,
  result: "ok" | "error",
  errorMessage: string | null,
): Promise<void> {
  const id = ctx.data.newId();
  const target = tool.targetArg ? args[tool.targetArg] : undefined;
  await ctx.data.insert(AUDIT_COLLECTION, id, {
    id,
    key_id: ctx.principal.keyId,
    key_name: ctx.principal.keyName,
    acts_as_user_id: ctx.principal.userId,
    transport: ctx.transport,
    tool: tool.name,
    arguments: redactForAudit(args),
    target_id: typeof target === "string" ? target : null,
    result,
    error: errorMessage,
    created_at: ctx.data.now(),
  });
}

/**
 * Runs one tool: existence → scope → argument validation → handler → audit.
 * Always throws a ToolError (caller-safe message) on failure.
 */
export async function runTool(ctx: ToolContext, name: unknown, rawArgs: unknown): Promise<Row> {
  const tool = typeof name === "string" ? TOOLS_BY_NAME.get(name) : undefined;
  if (!tool) {
    throw new ToolError("not_found", "Unknown tool. Call tools/list to see the available tools.");
  }
  if (!ctx.principal.scopes.includes(tool.scope)) {
    throw new ToolError(
      "forbidden",
      `This API key does not have the "${tool.scope}" scope required by ${tool.name}.`,
    );
  }
  const args = validateArguments(tool.inputSchema, rawArgs);

  if (tool.scope !== "write") {
    try {
      return await tool.handler(ctx, args);
    } catch (err) {
      throw toToolError(ctx, tool, err);
    }
  }

  let result: Row;
  try {
    result = await tool.handler(ctx, args);
  } catch (err) {
    const toolError = toToolError(ctx, tool, err);
    await recordAudit(ctx, tool, args, "error", toolError.message).catch((auditErr) => {
      ctx.logError?.("api audit write failed", { tool: tool.name, error: describe(auditErr) });
    });
    throw toolError;
  }
  try {
    await recordAudit(ctx, tool, args, "ok", null);
  } catch (auditErr) {
    ctx.logError?.("api audit write failed", { tool: tool.name, error: describe(auditErr) });
    return { ...result, audit_warning: "The change was applied but could not be written to the audit log." };
  }
  return result;
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : "unknown error";
}

function toToolError(ctx: ToolContext, tool: ToolDefinition, err: unknown): ToolError {
  if (err instanceof ToolError) return err;
  // Internal details stay in the server log; the caller gets a generic message.
  ctx.logError?.("api tool failed", {
    tool: tool.name,
    keyId: ctx.principal.keyId,
    error: describe(err),
  });
  return new ToolError("internal", "The request could not be completed. Please try again later.");
}
