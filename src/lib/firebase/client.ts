import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit as firestoreLimit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type QueryConstraint,
  type Unsubscribe,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import {
  firebaseAuth,
  firebaseFunctionsBaseUrl,
  firebaseStorage,
  firestore,
  siteUrl,
} from "./config";

export type DbError = {
  message: string;
  code?: string;
};

export type QueryResult<T = any> = {
  data: T;
  error: DbError | null;
  count?: number | null;
};

type FilterOp =
  | { type: "eq"; column: string; value: unknown }
  | { type: "neq"; column: string; value: unknown }
  | { type: "in"; column: string; values: unknown[] }
  | { type: "is"; column: string; value: null | boolean }
  | { type: "not"; column: string; op: string; value: unknown }
  | { type: "ilike"; column: string; pattern: string }
  | { type: "contains"; column: string; value: unknown };

type OrderSpec = {
  column: string;
  ascending: boolean;
};

type SelectOptions = {
  count?: "exact" | "planned" | "estimated";
  head?: boolean;
};

type UpsertOptions = {
  onConflict?: string;
  ignoreDuplicates?: boolean;
};

function nowIso(): string {
  return new Date().toISOString();
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function randomHex(bytes: number): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return Array.from({ length: bytes * 2 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join("");
}

function generateTrainingCode(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const suffix = generateUuid().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `TRN-${y}${m}${d}-${suffix}`;
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Adds a document unless someone else just did, and returns the stored one.
 * A transaction, because a plain write that the server refuses leaves this
 * browser believing the document does not exist.
 */
async function addIfMissing(
  target: DocumentReference,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    return await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(target);
      if (snap.exists()) return { id: snap.id, ...snap.data() };
      tx.set(target, data);
      return data;
    });
  } catch (err) {
    // Added between the look and the write: the rules refuse the overwrite.
    const snap = await getDoc(target).catch(() => null);
    if (!snap?.exists()) throw err;
    return { id: snap.id, ...snap.data() };
  }
}

function primaryKeyField(table: string): string {
  return table === "company_settings" ? "org_id" : "id";
}

function applyInsertDefaults(
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const now = nowIso();
  const pk = primaryKeyField(table);
  const next: Record<string, unknown> = { ...row };

  if (pk === "id" && !next.id) {
    next.id = generateUuid();
  }
  if (!next.created_at) {
    next.created_at = now;
  }

  switch (table) {
    case "organizations":
      if (next.type === undefined) next.type = "tenant";
      if (next.iso_accreditations === undefined) next.iso_accreditations = [];
      if (next.status === undefined) next.status = "active";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "profiles":
      if (next.full_name === undefined) next.full_name = "";
      if (next.role === undefined) next.role = "individual";
      if (next.approval_status === undefined) next.approval_status = "pending";
      if (next.is_active === undefined) next.is_active = true;
      if (!next.updated_at) next.updated_at = now;
      break;
    case "org_invites":
      if (!next.token) next.token = randomHex(24);
      if (next.accepted_at === undefined) next.accepted_at = null;
      if (!next.expires_at) {
        next.expires_at = new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString();
      }
      break;
    case "org_accreditations":
      if (next.certificate_number === undefined) next.certificate_number = "";
      if (next.scope === undefined) next.scope = "";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "learner_educations":
      if (next.field_of_study === undefined) next.field_of_study = "";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "learner_skills":
      if (next.proficiency === undefined) next.proficiency = "intermediate";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "training_programmes":
      if (next.description === undefined) next.description = "";
      if (next.status === undefined) next.status = "draft";
      if (next.price_cents === undefined) next.price_cents = 0;
      if (next.delivery_mode === undefined) next.delivery_mode = "onsite";
      if (next.submission_notes === undefined) next.submission_notes = "";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "programme_training_assets":
      if (next.source_type === undefined) next.source_type = "file";
      break;
    case "training_sessions":
      if (next.status === undefined) next.status = "scheduled";
      if (next.mode === undefined) next.mode = "onsite";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "enrollments":
      if (next.status === undefined) next.status = "enrolled";
      break;
    case "assessments":
      if (next.passing_score === undefined) next.passing_score = 70;
      break;
    case "assessment_attempts":
      if (!next.submitted_at) next.submitted_at = now;
      break;
    case "certificates":
    case "certificate_holds":
      if (!next.issued_at) next.issued_at = now;
      break;
    case "invoices":
      if (next.amount_cents === undefined) next.amount_cents = 0;
      if (next.currency === undefined) next.currency = "INR";
      if (next.status === undefined) next.status = "draft";
      break;
    case "training_participant_payments":
      if (next.amount_cents === undefined) next.amount_cents = 0;
      if (next.currency === undefined) next.currency = "INR";
      if (next.payment_status === undefined) next.payment_status = "pending";
      if (!next.updated_at) next.updated_at = now;
      break;
    case "programme_assignments":
      if (next.status === undefined) next.status = "active";
      if (!next.assigned_at) next.assigned_at = now;
      break;
    case "training_requests":
      if (!next.training_code || !String(next.training_code).trim()) {
        next.training_code = generateTrainingCode();
      }
      if (next.message === undefined) next.message = "";
      if (next.status === undefined) next.status = "pending";
      if (next.employee_ids === undefined) next.employee_ids = [];
      if (next.hidden_from_qi === undefined) next.hidden_from_qi = false;
      if (!next.updated_at) next.updated_at = now;
      break;
    case "trainee_evaluations":
      if (next.status === undefined) next.status = "pending_send";
      if (next.questions === undefined) next.questions = [];
      if (next.question_evaluations === undefined) next.question_evaluations = [];
      if (!next.updated_at) next.updated_at = now;
      break;
    case "app_notifications":
      if (next.kind === undefined) next.kind = "general";
      if (next.metadata === undefined) next.metadata = {};
      if (next.read_at === undefined) next.read_at = null;
      break;
    case "company_settings":
      if (next.ai_enabled === undefined) next.ai_enabled = false;
      if (next.letterhead_show_gst === undefined) next.letterhead_show_gst = true;
      if (next.letterhead_primary_color === undefined) {
        next.letterhead_primary_color = "#0a3d4c";
      }
      if (next.letterhead_accent_color === undefined) {
        next.letterhead_accent_color = "#c9a227";
      }
      if (next.theme_primary_color === undefined) {
        next.theme_primary_color = "#4f46e5";
      }
      if (next.theme_accent_color === undefined) {
        next.theme_accent_color = "#0f172a";
      }
      if (next.theme_mode === undefined) next.theme_mode = "light";
      if (next.theme_sidebar_style === undefined) next.theme_sidebar_style = "dark";
      if (next.meeting_prefer_free_external === undefined) {
        next.meeting_prefer_free_external = true;
      }
      if (next.meeting_default_platform === undefined) {
        next.meeting_default_platform = "google_meet";
      }
      if (next.meeting_mute_on_entry === undefined) next.meeting_mute_on_entry = true;
      if (next.meeting_waiting_room === undefined) next.meeting_waiting_room = false;
      if (next.meeting_allow_screen_share === undefined) {
        next.meeting_allow_screen_share = true;
      }
      if (next.meeting_allow_chat === undefined) next.meeting_allow_chat = true;
      if (next.meeting_recording_enabled === undefined) {
        next.meeting_recording_enabled = false;
      }
      if (next.meeting_ai_summary_enabled === undefined) {
        next.meeting_ai_summary_enabled = false;
      }
      if (!next.updated_at) next.updated_at = now;
      break;
    case "company_ai_providers":
      if (next.is_active === undefined) next.is_active = false;
      if (!next.updated_at) next.updated_at = now;
      break;
    case "company_ai_skills":
      if (next.description === undefined) next.description = "";
      if (next.is_active === undefined) next.is_active = true;
      if (!next.updated_at) next.updated_at = now;
      break;
    default:
      break;
  }

  return stripUndefined(next);
}

function matchesFilter(row: Record<string, unknown>, filter: FilterOp): boolean {
  const val = row[filter.column];
  switch (filter.type) {
    case "eq":
      return val === filter.value;
    case "neq":
      return val !== filter.value;
    case "in":
      return filter.values.includes(val);
    case "is":
      if (filter.value === null) return val === null || val === undefined;
      return val === filter.value;
    case "not":
      if (filter.op === "is" && filter.value === null) {
        return val !== null && val !== undefined;
      }
      if (filter.op === "eq") return val !== filter.value;
      if (filter.op === "in" && Array.isArray(filter.value)) {
        return !filter.value.includes(val);
      }
      return true;
    case "ilike": {
      if (typeof val !== "string") return false;
      const escaped = filter.pattern
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/%/g, ".*")
        .replace(/_/g, ".");
      return new RegExp(`^${escaped}$`, "i").test(val);
    }
    case "contains": {
      if (Array.isArray(val) && Array.isArray(filter.value)) {
        return filter.value.every((item) => val.includes(item));
      }
      if (Array.isArray(val)) {
        return val.includes(filter.value);
      }
      return false;
    }
    default:
      return true;
  }
}

function compareValues(a: unknown, b: unknown, ascending: boolean): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  let cmp = 0;
  if (typeof a === "number" && typeof b === "number") {
    cmp = a - b;
  } else if (typeof a === "boolean" && typeof b === "boolean") {
    cmp = Number(a) - Number(b);
  } else {
    cmp = String(a).localeCompare(String(b));
  }
  return ascending ? cmp : -cmp;
}

function projectRow(
  row: Record<string, unknown>,
  selectColumns: string | null,
): Record<string, unknown> {
  if (!selectColumns || selectColumns.trim() === "*") {
    return row;
  }
  const cols = selectColumns
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cols.length === 0 || cols.includes("*")) return row;
  const out: Record<string, unknown> = {};
  for (const col of cols) {
    out[col] = row[col] !== undefined ? row[col] : null;
  }
  return out;
}

const MAX_BATCH_OPS = 450;

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(firestore);
    for (const op of ops.slice(i, i + MAX_BATCH_OPS)) {
      op(batch);
    }
    await batch.commit();
  }
}

/** Firestore accepts at most this many values in one `in` filter. */
const MAX_IN_VALUES = 30;

export function inChunks<T>(items: readonly T[], size = MAX_IN_VALUES): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Documents by id. A long list is read 30 at a time: hundreds of single reads
 * at once hold up the whole page.
 */
async function getDocsById(
  table: string,
  ids: string[],
): Promise<Array<DocumentSnapshot | null>> {
  if (ids.length > MAX_IN_VALUES) {
    try {
      const pages = await Promise.all(
        inChunks(ids).map((chunk) =>
          getDocs(
            query(collection(firestore, table), where(documentId(), "in", chunk)),
          ),
        ),
      );
      return pages.flatMap((page) => page.docs);
    } catch (err) {
      // One hidden record refuses the whole query: ask for each one below.
      if ((err as { code?: string }).code !== "permission-denied") throw err;
    }
  }
  // One record the user may not see must not hide the others: leave it out.
  return Promise.all(
    ids.map((id) =>
      getDoc(doc(firestore, table, id)).catch((err: unknown) => {
        if ((err as { code?: string }).code === "permission-denied") return null;
        throw err;
      }),
    ),
  );
}

async function fetchMatchingDocs(
  table: string,
  filters: FilterOp[],
  serverLimit?: number | null,
): Promise<Array<{ docId: string; data: Record<string, unknown> }>> {
  const pk = primaryKeyField(table);

  // Fast path: direct primary key eq lookup
  const pkEq = filters.find((f) => f.type === "eq" && f.column === pk);
  if (
    pkEq &&
    pkEq.type === "eq" &&
    typeof pkEq.value === "string" &&
    pkEq.value.length > 0
  ) {
    const snap = await getDoc(doc(firestore, table, pkEq.value));
    if (!snap.exists()) return [];
    const data = { [pk]: snap.id, ...snap.data() } as Record<string, unknown>;
    if (filters.every((f) => matchesFilter(data, f))) {
      return [{ docId: snap.id, data }];
    }
    return [];
  }

  // Fast path: direct primary key `in` lookup
  const pkIn = filters.find((f) => f.type === "in" && f.column === pk);
  if (pkIn && pkIn.type === "in") {
    const ids = Array.from(
      new Set(pkIn.values.filter((v): v is string => typeof v === "string" && v.length > 0)),
    );
    if (ids.length === 0) return [];
    const snaps = await getDocsById(table, ids);
    const results: Array<{ docId: string; data: Record<string, unknown> }> = [];
    for (const snap of snaps) {
      if (!snap?.exists()) continue;
      const data = { [pk]: snap.id, ...snap.data() } as Record<string, unknown>;
      if (filters.every((f) => matchesFilter(data, f))) {
        results.push({ docId: snap.id, data });
      }
    }
    return results;
  }

  // Push only what Firestore answers without a composite index: every equality
  // filter (it merges their single-field indexes), or else one other filter.
  const constraints: QueryConstraint[] = [];
  for (const f of filters) {
    if (f.type === "eq" && f.value !== undefined) {
      for (const e of filters) {
        if (e.type === "eq" && e.value !== undefined) {
          constraints.push(where(e.column, "==", e.value));
        }
      }
      break;
    }
    if (f.type === "contains" && Array.isArray(f.value) && f.value.length === 1) {
      constraints.push(where(f.column, "array-contains", f.value[0]));
      break;
    }
    if (
      f.type === "in" &&
      f.values.length > 0 &&
      f.values.length <= MAX_IN_VALUES
    ) {
      constraints.push(where(f.column, "in", f.values));
      break;
    }
  }

  // Push server-side limit only when every filter was pushed server-side
  const allFiltersServerSide = constraints.length === filters.length;
  if (allFiltersServerSide && serverLimit != null && serverLimit > 0) {
    constraints.push(firestoreLimit(serverLimit));
  }

  // Short-circuit empty `in` filter
  if (filters.some((f) => f.type === "in" && f.values.length === 0)) {
    return [];
  }

  const colRef = collection(firestore, table);
  // A long `in` list with nothing better to narrow by is asked 30 at a time,
  // instead of downloading the whole collection.
  const longIn =
    constraints.length === 0
      ? filters.find(
          (f) =>
            f.type === "in" &&
            f.values.every((v) => v !== null && v !== undefined),
        )
      : undefined;
  const queries =
    longIn?.type === "in"
      ? inChunks([...new Set(longIn.values)]).map((chunk) =>
          query(colRef, where(longIn.column, "in", chunk)),
        )
      : [constraints.length > 0 ? query(colRef, ...constraints) : colRef];
  const snapshots = await Promise.all(queries.map((q) => getDocs(q)));

  const results: Array<{ docId: string; data: Record<string, unknown> }> = [];
  for (const docSnap of snapshots.flatMap((s) => s.docs)) {
    const data = { [pk]: docSnap.id, ...docSnap.data() } as Record<string, unknown>;
    if (filters.every((f) => matchesFilter(data, f))) {
      results.push({ docId: docSnap.id, data });
    }
  }
  return results;
}

class FirestoreQueryBuilder<T = any> implements PromiseLike<QueryResult<T>> {
  private readonly table: string;
  private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectColumns: string | null = null;
  private selectOptions: SelectOptions | null = null;
  private returnData = false;
  private payload: unknown = null;
  private upsertOptions: UpsertOptions | null = null;
  private filters: FilterOp[] = [];
  private orders: OrderSpec[] = [];
  private limitCount: number | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(table: string) {
    this.table = table;
  }

  select(columns = "*", options?: SelectOptions): this {
    this.selectColumns = columns;
    if (options) this.selectOptions = options;
    this.returnData = true;
    return this;
  }

  insert(values: Record<string, unknown> | Array<Record<string, unknown>>): this {
    this.mode = "insert";
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>): this {
    this.mode = "update";
    this.payload = values;
    return this;
  }

  upsert(
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: UpsertOptions,
  ): this {
    this.mode = "upsert";
    this.payload = values;
    this.upsertOptions = options ?? null;
    return this;
  }

  delete(): this {
    this.mode = "delete";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ type: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push({ type: "neq", column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ type: "in", column, values });
    return this;
  }

  is(column: string, value: null | boolean): this {
    this.filters.push({ type: "is", column, value });
    return this;
  }

  not(column: string, op: string, value: unknown): this {
    this.filters.push({ type: "not", column, op, value });
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filters.push({ type: "ilike", column, pattern });
    return this;
  }

  contains(column: string, value: unknown): this {
    this.filters.push({ type: "contains", column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({
      column,
      ascending: options?.ascending !== false,
    });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  single(): FirestoreQueryBuilder<any> {
    this.singleMode = "single";
    return this as unknown as FirestoreQueryBuilder<any>;
  }

  maybeSingle(): FirestoreQueryBuilder<any> {
    this.singleMode = "maybeSingle";
    return this as unknown as FirestoreQueryBuilder<any>;
  }

  private finalizeRows(
    rows: Array<Record<string, unknown>>,
  ): QueryResult<T> {
    let sorted = rows;
    if (this.orders.length > 0) {
      sorted = [...rows].sort((a, b) => {
        for (const o of this.orders) {
          const cmp = compareValues(a[o.column], b[o.column], o.ascending);
          if (cmp !== 0) return cmp;
        }
        return 0;
      });
    }

    const totalCount = sorted.length;

    if (this.selectOptions?.head) {
      return {
        data: null as T,
        error: null,
        count: totalCount,
      };
    }

    if (this.limitCount !== null && this.limitCount >= 0) {
      sorted = sorted.slice(0, this.limitCount);
    }

    const projected = sorted.map((r) => projectRow(r, this.selectColumns));

    if (this.singleMode === "single") {
      if (projected.length === 0) {
        return {
          data: null as T,
          error: { message: "Record not found." },
          count: totalCount,
        };
      }
      return {
        data: projected[0] as T,
        error: null,
        count: totalCount,
      };
    }

    if (this.singleMode === "maybeSingle") {
      return {
        data: (projected[0] ?? null) as T,
        error: null,
        count: totalCount,
      };
    }

    return {
      data: projected as T,
      error: null,
      count: this.selectOptions?.count ? totalCount : undefined,
    };
  }

  private async execute(): Promise<QueryResult<T>> {
    try {
      const pk = primaryKeyField(this.table);

      if (this.mode === "select") {
        // Fast path: server-side count aggregation for head: true count queries
        if (this.selectOptions?.head && this.filters.length <= 1) {
          const single = this.filters[0];
          const colRef = collection(firestore, this.table);
          if (!single) {
            const agg = await getCountFromServer(colRef);
            return { data: null as T, error: null, count: agg.data().count };
          }
          if (single.type === "eq" && single.value !== undefined) {
            const agg = await getCountFromServer(
              query(colRef, where(single.column, "==", single.value)),
            );
            return { data: null as T, error: null, count: agg.data().count };
          }
          if (
            single.type === "in" &&
            single.values.length > 0 &&
            single.values.length <= MAX_IN_VALUES
          ) {
            const agg = await getCountFromServer(
              query(colRef, where(single.column, "in", single.values)),
            );
            return { data: null as T, error: null, count: agg.data().count };
          }
        }
        // Several equality filters need no index of their own either.
        if (
          this.selectOptions?.head &&
          this.filters.length > 1 &&
          this.filters.every((f) => f.type === "eq" && f.value !== undefined)
        ) {
          const agg = await getCountFromServer(
            query(
              collection(firestore, this.table),
              ...this.filters.flatMap((f) =>
                f.type === "eq" ? [where(f.column, "==", f.value)] : [],
              ),
            ),
          );
          return { data: null as T, error: null, count: agg.data().count };
        }
        const safeLimit = this.orders.length === 0 ? this.limitCount : null;
        const docs = await fetchMatchingDocs(this.table, this.filters, safeLimit);
        return this.finalizeRows(docs.map((d) => d.data));
      }

      if (this.mode === "insert") {
        const rawRows = Array.isArray(this.payload)
          ? (this.payload as Array<Record<string, unknown>>)
          : [this.payload as Record<string, unknown>];
        const inserted: Array<Record<string, unknown>> = [];

        if (rawRows.length === 1) {
          const docData = applyInsertDefaults(this.table, rawRows[0]);
          const docId = String(docData[pk]);
          await setDoc(doc(firestore, this.table, docId), docData);
          inserted.push(docData);
        } else if (rawRows.length > 1) {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          for (const raw of rawRows) {
            const docData = applyInsertDefaults(this.table, raw);
            const docId = String(docData[pk]);
            ops.push((batch) => batch.set(doc(firestore, this.table, docId), docData));
            inserted.push(docData);
          }
          await commitInChunks(ops);
        }

        if (!this.returnData && this.singleMode === "none") {
          return { data: null as T, error: null };
        }
        return this.finalizeRows(inserted);
      }

      if (this.mode === "upsert") {
        const rawRows = Array.isArray(this.payload)
          ? (this.payload as Array<Record<string, unknown>>)
          : [this.payload as Record<string, unknown>];
        const conflictCols = (this.upsertOptions?.onConflict ?? pk)
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);

        const upserted: Array<Record<string, unknown>> = [];

        // Adding only what is missing: each row is its own transaction, so
        // several can run side by side.
        if (
          this.upsertOptions?.ignoreDuplicates &&
          conflictCols.length === 1 &&
          conflictCols[0] === pk &&
          rawRows.every((raw) => raw[pk])
        ) {
          for (const chunk of inChunks(rawRows, 20)) {
            upserted.push(
              ...(await Promise.all(
                chunk.map((raw) => {
                  const docData = applyInsertDefaults(this.table, raw);
                  return addIfMissing(
                    doc(firestore, this.table, String(docData[pk])),
                    docData,
                  );
                }),
              )),
            );
          }
          if (!this.returnData && this.singleMode === "none") {
            return { data: null as T, error: null };
          }
          return this.finalizeRows(upserted);
        }

        for (const raw of rawRows) {
          let existing: { docId: string; data: Record<string, unknown> } | null =
            null;

          if (conflictCols.length === 1 && conflictCols[0] === pk && raw[pk]) {
            const snap = await getDoc(doc(firestore, this.table, String(raw[pk])));
            if (snap.exists()) {
              existing = {
                docId: snap.id,
                data: { [pk]: snap.id, ...snap.data() } as Record<string, unknown>,
              };
            }
          } else if (conflictCols.length > 0) {
            const conflictFilters: FilterOp[] = conflictCols
              .filter((c) => raw[c] !== undefined)
              .map((c) => ({ type: "eq", column: c, value: raw[c] }));
            if (conflictFilters.length === conflictCols.length) {
              const matches = await fetchMatchingDocs(this.table, conflictFilters);
              if (matches.length > 0) {
                existing = matches[0];
              }
            }
          }

          if (existing) {
            if (this.upsertOptions?.ignoreDuplicates) {
              upserted.push(existing.data);
              continue;
            }
            const merged = stripUndefined({
              ...existing.data,
              ...raw,
              [pk]: existing.docId,
              created_at: existing.data.created_at ?? nowIso(),
              updated_at: nowIso(),
            });
            await setDoc(doc(firestore, this.table, existing.docId), merged, {
              merge: true,
            });
            upserted.push(merged);
          } else {
            const docData = applyInsertDefaults(this.table, raw);
            const docId = String(docData[pk]);
            const target = doc(firestore, this.table, docId);
            if (this.upsertOptions?.ignoreDuplicates) {
              upserted.push(await addIfMissing(target, docData));
              continue;
            }
            await setDoc(target, docData);
            upserted.push(docData);
          }
        }

        if (!this.returnData && this.singleMode === "none") {
          return { data: null as T, error: null };
        }
        return this.finalizeRows(upserted);
      }

      if (this.mode === "update") {
        const docs = await fetchMatchingDocs(this.table, this.filters);
        const patch = stripUndefined({
          ...(this.payload as Record<string, unknown>),
          updated_at: nowIso(),
        });
        const updatedRows: Array<Record<string, unknown>> = [];

        if (docs.length === 1) {
          const target = docs[0];
          await updateDoc(doc(firestore, this.table, target.docId), patch);
          updatedRows.push({ ...target.data, ...patch });
        } else if (docs.length > 1) {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          for (const target of docs) {
            ops.push((batch) =>
              batch.update(doc(firestore, this.table, target.docId), patch),
            );
            updatedRows.push({ ...target.data, ...patch });
          }
          await commitInChunks(ops);
        }

        if (!this.returnData && this.singleMode === "none") {
          return { data: null as T, error: null };
        }
        return this.finalizeRows(updatedRows);
      }

      if (this.mode === "delete") {
        const docs = await fetchMatchingDocs(this.table, this.filters);
        if (docs.length === 1) {
          await deleteDoc(doc(firestore, this.table, docs[0].docId));
        } else if (docs.length > 1) {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          for (const target of docs) {
            ops.push((batch) =>
              batch.delete(doc(firestore, this.table, target.docId)),
            );
          }
          await commitInChunks(ops);
        }

        if (!this.returnData && this.singleMode === "none") {
          return { data: null as T, error: null };
        }
        return this.finalizeRows(docs.map((d) => d.data));
      }

      return { data: null as T, error: null };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Database operation failed.";
      return {
        data: null as T,
        error: { message },
      };
    }
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?:
      | ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

// Cache of Firebase Storage download URLs populated on upload / fetch
const storageUrlCache = new Map<string, string>();

function storageObjectPath(bucket: string, path: string): string {
  const clean = path.replace(/^\/+/, "");
  return `${bucket}/${clean}`;
}

export const storageClient = {
  from(bucket: string) {
    return {
      async upload(
        path: string,
        file: Blob | File | Uint8Array | ArrayBuffer,
        options?: { contentType?: string; upsert?: boolean; cacheControl?: string },
      ): Promise<{ data: { path: string; url: string } | null; error: DbError | null }> {
        try {
          const fullPath = storageObjectPath(bucket, path);
          const objRef = storageRef(firebaseStorage, fullPath);
          const metadata: { contentType?: string; cacheControl?: string } = {};
          if (options?.contentType) metadata.contentType = options.contentType;
          if (options?.cacheControl) {
            metadata.cacheControl = options.cacheControl;
          }
          await uploadBytes(
            objRef,
            file,
            Object.keys(metadata).length > 0 ? metadata : undefined,
          );
          const url = await getDownloadURL(objRef);
          storageUrlCache.set(fullPath, url);
          return { data: { path, url }, error: null };
        } catch (err) {
          return {
            data: null,
            error: {
              message:
                err instanceof Error ? err.message : "Storage upload failed.",
            },
          };
        }
      },

      async getDownloadUrl(
        path: string,
      ): Promise<{ data: { publicUrl: string } | null; error: DbError | null }> {
        try {
          const fullPath = storageObjectPath(bucket, path);
          const cached = storageUrlCache.get(fullPath);
          if (cached) {
            return { data: { publicUrl: cached }, error: null };
          }
          const objRef = storageRef(firebaseStorage, fullPath);
          const url = await getDownloadURL(objRef);
          storageUrlCache.set(fullPath, url);
          return { data: { publicUrl: url }, error: null };
        } catch (err) {
          return {
            data: null,
            error: {
              message:
                err instanceof Error
                  ? err.message
                  : "Failed to resolve file URL.",
            },
          };
        }
      },

      getPublicUrl(path: string): { data: { publicUrl: string } } {
        const fullPath = storageObjectPath(bucket, path);
        const cached = storageUrlCache.get(fullPath);
        if (cached) {
          return { data: { publicUrl: cached } };
        }
        const bucketName = firebaseStorage.app.options.storageBucket ?? "";
        const encoded = encodeURIComponent(fullPath);
        return {
          data: {
            publicUrl: `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encoded}?alt=media`,
          },
        };
      },

      async createSignedUrl(
        path: string,
        _expiresInSeconds?: number,
      ): Promise<{ data: { signedUrl: string } | null; error: DbError | null }> {
        try {
          const fullPath = storageObjectPath(bucket, path);
          const objRef = storageRef(firebaseStorage, fullPath);
          const url = await getDownloadURL(objRef);
          storageUrlCache.set(fullPath, url);
          return { data: { signedUrl: url }, error: null };
        } catch (err) {
          return {
            data: null,
            error: {
              message:
                err instanceof Error
                  ? err.message
                  : "Failed to create download link.",
            },
          };
        }
      },

      async remove(
        paths: string[],
      ): Promise<{ data: string[] | null; error: DbError | null }> {
        try {
          await Promise.all(
            paths.map(async (p) => {
              const fullPath = storageObjectPath(bucket, p);
              storageUrlCache.delete(fullPath);
              try {
                await deleteObject(storageRef(firebaseStorage, fullPath));
              } catch {
                /* ignore missing object */
              }
            }),
          );
          return { data: paths, error: null };
        } catch (err) {
          return {
            data: null,
            error: {
              message:
                err instanceof Error ? err.message : "Failed to remove file.",
            },
          };
        }
      },
    };
  },
};

const FUNCTION_NAME_MAP: Record<string, string> = {
  "create-individual": "createIndividual",
  "create-organization": "createOrganization",
  "create-trainer": "createTrainer",
  "delete-trainer": "deleteTrainer",
  "draft-training-invitation-email": "draftTrainingInvitationEmail",
  "evaluate-trainee-answers": "evaluateTraineeAnswers",
  "generate-answer-sheet": "generateAnswerSheet",
  "generate-presentation": "generatePresentation",
  "generate-question-paper": "generateQuestionPaper",
  "rate-training-effectiveness": "rateTrainingEffectiveness",
  "send-training-invitation": "sendTrainingInvitation",
};

export const functionsClient = {
  async invoke<T = unknown>(
    functionName: string,
    options?: { body?: unknown; keepalive?: boolean },
  ): Promise<{ data: T | null; error: DbError | null }> {
    try {
      const user = firebaseAuth.currentUser;
      const token = user ? await user.getIdToken() : null;
      const resolvedName = FUNCTION_NAME_MAP[functionName] ?? functionName;
      const endpoint = `${firebaseFunctionsBaseUrl}/${resolvedName}`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(options?.body ?? {}),
        keepalive: options?.keepalive,
      });

      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        let msg = `Function ${functionName} failed with status ${res.status}.`;
        if (
          parsed &&
          typeof parsed === "object" &&
          "error" in parsed &&
          typeof (parsed as { error?: unknown }).error === "string" &&
          (parsed as { error: string }).error.trim()
        ) {
          msg = (parsed as { error: string }).error;
        }
        return { data: parsed as T | null, error: { message: msg } };
      }

      return { data: parsed as T, error: null };
    } catch (err) {
      return {
        data: null,
        error: {
          // A network/CORS failure surfaces as the browser's bare "Failed to
          // fetch"; say what it means. The usual cause is that this server
          // function has not been deployed yet.
          message:
            err instanceof TypeError || !(err instanceof Error)
              ? `Could not reach the server function "${functionName}". It may not be deployed yet, or you are offline.`
              : err.message,
        },
      };
    }
  },
};

async function executeRpc<T = unknown>(
  name: string,
  params?: Record<string, unknown>,
): Promise<QueryResult<T>> {
  try {
    if (name === "get_platform_bank_details") {
      const orgSnap = await getDocs(
        query(
          collection(firestore, "organizations"),
          where("type", "==", "platform"),
        ),
      );
      if (orgSnap.empty) {
        return { data: [] as T, error: null };
      }
      const platformOrgId = orgSnap.docs[0].id;
      const settingsSnap = await getDoc(
        doc(firestore, "company_settings", platformOrgId),
      );
      if (!settingsSnap.exists()) {
        // fallback search by org_id field
        const qSnap = await getDocs(
          query(
            collection(firestore, "company_settings"),
            where("org_id", "==", platformOrgId),
          ),
        );
        if (qSnap.empty) return { data: [] as T, error: null };
        const cs = qSnap.docs[0].data();
        return {
          data: [
            {
              bank_name: cs.bank_name ?? null,
              bank_account_name: cs.bank_account_name ?? null,
              bank_account_number: cs.bank_account_number ?? null,
              bank_ifsc: cs.bank_ifsc ?? null,
              bank_branch: cs.bank_branch ?? null,
              bank_upi_id: cs.bank_upi_id ?? null,
              company_name: cs.letterhead_company_name ?? null,
            },
          ] as T,
          error: null,
        };
      }
      const cs = settingsSnap.data();
      return {
        data: [
          {
            bank_name: cs.bank_name ?? null,
            bank_account_name: cs.bank_account_name ?? null,
            bank_account_number: cs.bank_account_number ?? null,
            bank_ifsc: cs.bank_ifsc ?? null,
            bank_branch: cs.bank_branch ?? null,
            bank_upi_id: cs.bank_upi_id ?? null,
            company_name: cs.letterhead_company_name ?? null,
          },
        ] as T,
        error: null,
      };
    }

    if (name === "get_trainer_profile") {
      const trainerId = String(params?.p_trainer_id ?? "").trim();
      if (!trainerId) return { data: [] as T, error: null };
      const snap = await getDoc(doc(firestore, "profiles", trainerId));
      if (!snap.exists()) return { data: [] as T, error: null };
      const p = snap.data();
      if (!["trainer", "super_admin", "employee"].includes(String(p.role))) {
        return { data: [] as T, error: null };
      }
      return {
        data: [
          {
            id: snap.id,
            full_name: p.full_name ?? "",
            designation: p.designation ?? null,
            email: p.email ?? null,
            mobile: p.mobile ?? null,
            photo_url: p.photo_url ?? null,
            qualification: p.qualification ?? null,
            education: p.education ?? null,
            experience: p.experience ?? null,
            skills: p.skills ?? null,
            city: p.city ?? null,
            state: p.state ?? null,
            country: p.country ?? null,
          },
        ] as T,
        error: null,
      };
    }

    if (name === "list_upcoming_trainings") {
      // Served by a Cloud Function: the website must not read training
      // requests directly (they hold participant and organization details).
      const { data, error } = await functionsClient.invoke<{
        items?: unknown[];
      }>("listUpcomingTrainings");
      if (error) return { data: null as T, error };
      return { data: (data?.items ?? []) as T, error: null };
    }

    return {
      data: null as T,
      error: { message: `Unknown RPC "${name}".` },
    };
  } catch (err) {
    return {
      data: null as T,
      error: {
        message: err instanceof Error ? err.message : `RPC "${name}" failed.`,
      },
    };
  }
}

export type RealtimeChannelHandle = {
  unsubscribes: Unsubscribe[];
};

/** At most one refresh in this time, however many changes arrive. */
const MIN_REFRESH_MS = 3000;

/**
 * Calls `onChange` after rows are added or changed. Watches only the newest and
 * the last changed row of each table, not the whole table, so a row deleted by
 * someone else shows with the next refresh. Waits while the tab is hidden.
 */
export function subscribeCollections(
  tables: string[],
  onChange: () => void,
  onStatus?: (status: "connecting" | "live" | "error") => void,
): () => void {
  const watched = tables.flatMap((table) =>
    ["created_at", "updated_at"].map((column) => ({ table, column })),
  );
  const unsubscribes: Unsubscribe[] = [];
  let initialized = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastRefresh = 0;
  let missedWhileHidden = false;
  onStatus?.("connecting");

  const refreshSoon = () => {
    if (document.hidden) {
      missedWhileHidden = true;
      return;
    }
    if (timer) return;
    const wait = Math.max(400, lastRefresh + MIN_REFRESH_MS - Date.now());
    timer = setTimeout(() => {
      timer = null;
      lastRefresh = Date.now();
      onChange();
    }, wait);
  };
  const onVisible = () => {
    if (document.hidden || !missedWhileHidden) return;
    missedWhileHidden = false;
    refreshSoon();
  };
  document.addEventListener("visibilitychange", onVisible);

  for (const { table, column } of watched) {
    let firstEvent = true;
    const unsub = onSnapshot(
      query(
        collection(firestore, table),
        orderBy(column, "desc"),
        firestoreLimit(1),
      ),
      () => {
        if (firstEvent) {
          firstEvent = false;
          initialized += 1;
          if (initialized >= watched.length) {
            onStatus?.("live");
          }
          return;
        }
        refreshSoon();
      },
      () => {
        onStatus?.("error");
      },
    );
    unsubscribes.push(unsub);
  }

  return () => {
    if (timer) clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    for (const unsub of unsubscribes) {
      unsub();
    }
  };
}

export const firebaseClient = {
  from<T = any[] | null>(table: string): FirestoreQueryBuilder<T> {
    return new FirestoreQueryBuilder<T>(table);
  },
  rpc<T = unknown>(
    name: string,
    params?: Record<string, unknown>,
  ): Promise<QueryResult<T>> {
    return executeRpc<T>(name, params);
  },
  storage: storageClient,
  functions: functionsClient,
  subscribeCollections,
};

export { firebaseAuth, firestore, firebaseStorage, siteUrl };
