import crypto from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import { STORAGE_BUCKET } from "./region";

if (getApps().length === 0) {
  initializeApp();
}

export const adminAuth = getAuth();
export const adminDb = getFirestore();
// Optional parts of AI replies (e.g. a written question's options) are undefined,
// which Firestore refuses to save. The website sets the same option.
adminDb.settings({ ignoreUndefinedProperties: true });
export const adminBucket = getStorage().bucket(STORAGE_BUCKET);

export function nowIso(): string {
  return new Date().toISOString();
}

export function generateUuid(): string {
  return crypto.randomUUID();
}

const ALLOWED_ORIGINS = new Set([
  "https://qictpl.com",
  "https://www.qictpl.com",
  "https://training-management-8b88e.web.app",
  "https://training-management-8b88e.firebaseapp.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
]);

export function setCorsHeaders(req: Request, res: Response): void {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
  }
  res.set("Access-Control-Allow-Headers", "authorization, content-type");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Max-Age", "86400");
}

export function handlePreflightOrMethod(
  req: Request,
  res: Response,
): boolean {
  if (req.method === "OPTIONS") {
    setCorsHeaders(req, res);
    res.status(204).send("");
    return true;
  }
  if (req.method !== "POST") {
    sendJson(req, res, { error: "Method not allowed. Use POST." }, 405);
    return true;
  }
  return false;
}

export function sendJson(
  req: Request,
  res: Response,
  payload: Record<string, unknown>,
  status = 200,
): void {
  setCorsHeaders(req, res);
  res.status(status).json(payload);
}

export type VerifiedCaller = {
  uid: string;
  email: string;
  profile: Record<string, unknown> | null;
};

export async function verifyBearerUser(
  req: Request,
): Promise<{ caller?: VerifiedCaller; error?: string; status?: number }> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { error: "Missing authorization", status: 401 };
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken) {
    return { error: "Missing authorization token", status: 401 };
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken, true);
    const snap = await adminDb.collection("profiles").doc(decoded.uid).get();
    const profile = snap.exists
      ? ({ id: snap.id, ...snap.data() } as Record<string, unknown>)
      : null;
    return {
      caller: {
        uid: decoded.uid,
        email: (decoded.email ?? "").toLowerCase(),
        profile,
      },
    };
  } catch {
    return { error: "Unauthorized", status: 401 };
  }
}

export function isApprovedQiStaff(
  profile: Record<string, unknown> | null,
): boolean {
  if (!profile) return false;
  const allowedRoles = ["super_admin", "trainer", "employee"];
  return (
    profile.approval_status === "approved" &&
    profile.is_active === true &&
    allowedRoles.includes(String(profile.role ?? ""))
  );
}

/** QI staff who run the office: everyone in isApprovedQiStaff except trainers. */
export function isApprovedQiOffice(
  profile: Record<string, unknown> | null,
): boolean {
  return isApprovedQiStaff(profile) && profile?.role !== "trainer";
}

export function isApprovedSuperAdmin(
  profile: Record<string, unknown> | null,
): boolean {
  if (!profile) return false;
  return (
    profile.approval_status === "approved" &&
    profile.is_active === true &&
    String(profile.role ?? "") === "super_admin"
  );
}

export async function ensureSystemOrg(
  type: "platform" | "independent",
  defaultName: string,
): Promise<string> {
  const existing = await adminDb
    .collection("organizations")
    .where("type", "==", type)
    .limit(1)
    .get();
  if (!existing.empty) {
    return existing.docs[0].id;
  }

  // Deterministic doc ID avoids duplicate system org creation under concurrent requests
  const deterministicId = `system-${type}`;
  const docRef = adminDb.collection("organizations").doc(deterministicId);
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (snap.exists) return;
    const now = nowIso();
    tx.set(docRef, {
      id: deterministicId,
      name: defaultName,
      type,
      industry: null,
      employee_count: null,
      iso_accreditations: [],
      city: null,
      country: null,
      contact_email: null,
      contact_phone: null,
      contact_person_name: null,
      status: "active",
      notes: null,
      gst_number: null,
      address: null,
      pin_code: null,
      state: null,
      logo_url: null,
      created_at: now,
      updated_at: now,
    });
  });
  return deterministicId;
}

// Lightweight Firestore + Storage query helper for migrated server handlers
type FilterOp =
  | { type: "eq"; column: string; value: unknown }
  | { type: "in"; column: string; values: unknown[] };

type OrderSpec = { column: string; ascending: boolean };

function pkField(table: string): string {
  return table === "company_settings" ? "org_id" : "id";
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function compareValues(a: unknown, b: unknown, ascending: boolean): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  let cmp = 0;
  if (typeof a === "number" && typeof b === "number") cmp = a - b;
  else if (typeof a === "boolean" && typeof b === "boolean") {
    cmp = Number(a) - Number(b);
  } else cmp = String(a).localeCompare(String(b));
  return ascending ? cmp : -cmp;
}

class AdminQueryBuilder implements PromiseLike<{ data: any; error: { message: string } | null }> {
  private mode: "select" | "insert" | "update" = "select";
  private payload: unknown = null;
  private returnData = false;
  private filters: FilterOp[] = [];
  private orders: OrderSpec[] = [];
  private limitCount: number | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";

  constructor(private readonly table: string) {}

  select(_cols = "*"): this {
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

  eq(column: string, value: unknown): this {
    this.filters.push({ type: "eq", column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ type: "in", column, values });
    return this;
  }

  order(column: string, opts?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: opts?.ascending !== false });
    return this;
  }

  limit(n: number): this {
    this.limitCount = n;
    return this;
  }

  single(): this {
    this.singleMode = "single";
    return this;
  }

  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }

  private async fetchMatching(): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
    const pk = pkField(this.table);
    const pkEq = this.filters.find((f) => f.type === "eq" && f.column === pk);
    if (pkEq && pkEq.type === "eq" && typeof pkEq.value === "string") {
      const snap = await adminDb.collection(this.table).doc(pkEq.value).get();
      if (!snap.exists) return [];
      const row = { [pk]: snap.id, ...snap.data() } as Record<string, unknown>;
      if (this.matchesAll(row)) return [{ id: snap.id, data: row }];
      return [];
    }

    const pkIn = this.filters.find((f) => f.type === "in" && f.column === pk);
    if (pkIn && pkIn.type === "in") {
      const ids = Array.from(
        new Set(pkIn.values.filter((v): v is string => typeof v === "string" && v.length > 0)),
      );
      if (ids.length === 0) return [];
      const snaps = await Promise.all(
        ids.map((id) => adminDb.collection(this.table).doc(id).get()),
      );
      const out: Array<{ id: string; data: Record<string, unknown> }> = [];
      for (const s of snaps) {
        if (!s.exists) continue;
        const row = { [pk]: s.id, ...s.data() } as Record<string, unknown>;
        if (this.matchesAll(row)) out.push({ id: s.id, data: row });
      }
      return out;
    }

    if (this.filters.some((f) => f.type === "in" && f.values.length === 0)) {
      return [];
    }

    let q: FirebaseFirestore.Query = adminDb.collection(this.table);
    for (const f of this.filters) {
      if (f.type === "eq" && f.value !== undefined) {
        q = q.where(f.column, "==", f.value);
        break;
      }
      if (f.type === "in" && f.values.length > 0 && f.values.length <= 30) {
        q = q.where(f.column, "in", f.values);
        break;
      }
    }

    const snap = await q.get();
    const out: Array<{ id: string; data: Record<string, unknown> }> = [];
    snap.forEach((docSnap) => {
      const row = { [pk]: docSnap.id, ...docSnap.data() } as Record<string, unknown>;
      if (this.matchesAll(row)) out.push({ id: docSnap.id, data: row });
    });
    return out;
  }

  private matchesAll(row: Record<string, unknown>): boolean {
    return this.filters.every((f) => {
      if (f.type === "eq") return row[f.column] === f.value;
      if (f.type === "in") return f.values.includes(row[f.column]);
      return true;
    });
  }

  private finalize(rows: Array<Record<string, unknown>>): { data: any; error: { message: string } | null } {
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
    if (this.limitCount !== null) {
      sorted = sorted.slice(0, this.limitCount);
    }
    if (this.singleMode === "single") {
      if (sorted.length === 0) return { data: null, error: { message: "Record not found." } };
      return { data: sorted[0], error: null };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: sorted[0] ?? null, error: null };
    }
    return { data: sorted, error: null };
  }

  private async execute(): Promise<{ data: any; error: { message: string } | null }> {
    try {
      const pk = pkField(this.table);
      if (this.mode === "select") {
        const docs = await this.fetchMatching();
        return this.finalize(docs.map((d) => d.data));
      }

      if (this.mode === "insert") {
        const rawRows = Array.isArray(this.payload)
          ? (this.payload as Array<Record<string, unknown>>)
          : [this.payload as Record<string, unknown>];
        const now = nowIso();
        const inserted: Array<Record<string, unknown>> = [];
        for (const raw of rawRows) {
          const docData = stripUndefined({
            ...(pk === "id" && !raw.id ? { id: generateUuid() } : {}),
            created_at: now,
            ...raw,
          });
          const docId = String(docData[pk]);
          await adminDb.collection(this.table).doc(docId).set(docData);
          inserted.push(docData);
        }
        if (!this.returnData && this.singleMode === "none") {
          return { data: null, error: null };
        }
        return this.finalize(inserted);
      }

      if (this.mode === "update") {
        const docs = await this.fetchMatching();
        const patch = stripUndefined({
          ...(this.payload as Record<string, unknown>),
          updated_at: nowIso(),
        });
        const updated: Array<Record<string, unknown>> = [];
        for (const d of docs) {
          await adminDb.collection(this.table).doc(d.id).update(patch);
          updated.push({ ...d.data, ...patch });
        }
        if (!this.returnData && this.singleMode === "none") {
          return { data: null, error: null };
        }
        return this.finalize(updated);
      }

      return { data: null, error: null };
    } catch (err) {
      return {
        data: null,
        error: { message: err instanceof Error ? err.message : "Database error" },
      };
    }
  }

  then<TResult1 = { data: any; error: { message: string } | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function createAdminClient() {
  const uploadedTokens = new Map<string, string>();
  return {
    from(table: string): AdminQueryBuilder {
      return new AdminQueryBuilder(table);
    },
    storage: {
      from(bucket: string) {
        return {
          async upload(
            path: string,
            content: Buffer | Uint8Array | string | Blob,
            options?: { contentType?: string; upsert?: boolean },
          ): Promise<{ data: { path: string; token: string } | null; error: { message: string } | null }> {
            try {
              const fullPath = `${bucket}/${path.replace(/^\/+/, "")}`;
              const file = adminBucket.file(fullPath);
              let buf: Buffer;
              if (Buffer.isBuffer(content)) {
                buf = content;
              } else if (content instanceof Uint8Array) {
                buf = Buffer.from(content);
              } else if (typeof content === "string") {
                buf = Buffer.from(content, "utf-8");
              } else {
                buf = Buffer.from(await content.arrayBuffer());
              }
              const downloadToken = generateUuid();
              await file.save(buf, {
                resumable: false,
                metadata: {
                  contentType: options?.contentType || "application/octet-stream",
                  metadata: {
                    firebaseStorageDownloadTokens: downloadToken,
                  },
                },
              });
              uploadedTokens.set(fullPath, downloadToken);
              return { data: { path, token: downloadToken }, error: null };
            } catch (err) {
              logger.error("Storage upload failed", { bucket, path, err });
              return {
                data: null,
                error: {
                  message: err instanceof Error ? err.message : "Storage upload failed",
                },
              };
            }
          },

          async download(
            path: string,
          ): Promise<{ data: Blob | null; error: { message: string } | null }> {
            try {
              const fullPath = `${bucket}/${path.replace(/^\/+/, "")}`;
              const [buf] = await adminBucket.file(fullPath).download();
              return { data: new Blob([new Uint8Array(buf)]), error: null };
            } catch (err) {
              return {
                data: null,
                error: {
                  message: err instanceof Error ? err.message : "Storage download failed",
                },
              };
            }
          },

          getPublicUrl(path: string): { data: { publicUrl: string } } {
            const fullPath = `${bucket}/${path.replace(/^\/+/, "")}`;
            const encoded = encodeURIComponent(fullPath);
            const token = uploadedTokens.get(fullPath);
            const tokenSuffix = token ? `&token=${encodeURIComponent(token)}` : "";
            return {
              data: {
                publicUrl: `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o/${encoded}?alt=media${tokenSuffix}`,
              },
            };
          },
        };
      },
    },
  };
}
