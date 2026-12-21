import { adminDb, generateUuid, nowIso } from "../firebaseAdmin";
import { ToolError } from "./errors";
import {
  SCAN_CAP,
  matchesFilters,
  sortRows,
  type DataLayer,
  type ListOptions,
  type Row,
} from "./data";

function pkField(collection: string): string {
  return collection === "company_settings" ? "org_id" : "id";
}

function toRow(collection: string, snap: FirebaseFirestore.DocumentSnapshot): Row {
  return { ...(snap.data() ?? {}), [pkField(collection)]: snap.id };
}

/** Firestore (Admin SDK) implementation of the agent API data layer. */
export const firestoreData: DataLayer = {
  now: nowIso,
  newId: generateUuid,

  async get(collection, id) {
    const snap = await adminDb.collection(collection).doc(id).get();
    return snap.exists ? toRow(collection, snap) : null;
  },

  async getMany(collection, ids) {
    const unique = Array.from(new Set(ids.filter((id) => id.length > 0)));
    if (unique.length === 0) return [];
    const refs = unique.map((id) => adminDb.collection(collection).doc(id));
    const snaps = await adminDb.getAll(...refs);
    return snaps.filter((s) => s.exists).map((s) => toRow(collection, s));
  },

  async list(collection, options: ListOptions = {}) {
    const filters = options.filters ?? [];
    const limit = Math.max(1, Math.min(options.limit ?? SCAN_CAP, SCAN_CAP));
    let query: FirebaseFirestore.Query = adminDb.collection(collection);

    if (filters.length === 0) {
      // Single-field ordering only: served by Firestore's automatic indexes.
      if (options.orderBy) {
        query = query.orderBy(options.orderBy.field, options.orderBy.direction);
      }
      const snap = await query.limit(limit).get();
      return snap.docs.map((d) => toRow(collection, d));
    }

    // Equality filters run server-side (no composite index needed); everything
    // else — plus ordering — is applied in memory over a capped scan.
    for (const f of filters) {
      if (f.op === "==" && f.value !== undefined && f.value !== null) {
        query = query.where(f.field, "==", f.value);
      }
    }
    const snap = await query.limit(SCAN_CAP).get();
    const rows = snap.docs
      .map((d) => toRow(collection, d))
      .filter((row) => matchesFilters(row, filters));
    return sortRows(rows, options.orderBy).slice(0, limit);
  },

  async insert(collection, id, row) {
    await adminDb.collection(collection).doc(id).create(row);
  },

  async update(collection, id, patch) {
    const ref = adminDb.collection(collection).doc(id);
    return adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ToolError("not_found", "Record not found.");
      const current = toRow(collection, snap);
      tx.update(ref, typeof patch === "function" ? patch(current) : patch);
      return current;
    });
  },
};
