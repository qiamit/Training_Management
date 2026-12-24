/**
 * Storage abstraction used by the agent API (MCP + REST).
 * Kept free of firebase imports so the tool registry and JSON-RPC dispatcher
 * can be unit-tested with an in-memory stub.
 */
export type Row = Record<string, unknown>;

/** "==" runs in the database; the other operators are applied in memory. */
export type FilterOp = "==" | "!=" | "in" | ">=" | "<=";

export type Filter = { field: string; op: FilterOp; value: unknown };

export type ListOptions = {
  filters?: Filter[];
  orderBy?: { field: string; direction: "asc" | "desc" };
  limit?: number;
};

export interface DataLayer {
  /** Current time as an ISO-8601 string. */
  now(): string;
  /** New random document id (UUID). */
  newId(): string;
  get(collection: string, id: string): Promise<Row | null>;
  getMany(collection: string, ids: string[]): Promise<Row[]>;
  list(collection: string, options?: ListOptions): Promise<Row[]>;
  /** Creates a document; fails if the id already exists. */
  insert(collection: string, id: string, row: Row): Promise<void>;
  /**
   * Atomically updates a document. `patch` may be a function of the current
   * row, run inside the transaction; it may throw to abort (e.g. on an
   * invalid state). Resolves with the row as it was before the update.
   */
  update(
    collection: string,
    id: string,
    patch: Row | ((current: Row) => Row),
  ): Promise<Row>;
}

/** Hard cap on documents read for one in-memory filtered scan. */
export const SCAN_CAP = 2000;

export function matchesFilters(row: Row, filters: Filter[]): boolean {
  return filters.every((f) => {
    const v = row[f.field];
    switch (f.op) {
      case "==":
        return f.value === null ? v === null || v === undefined : v === f.value;
      case "!=":
        return v !== f.value;
      case "in":
        return Array.isArray(f.value) && f.value.includes(v);
      case ">=":
        return typeof v === "string" && typeof f.value === "string" && v >= f.value;
      case "<=":
        return typeof v === "string" && typeof f.value === "string" && v <= f.value;
      default:
        return false;
    }
  });
}

export function sortRows(
  rows: Row[],
  orderBy: { field: string; direction: "asc" | "desc" } | undefined,
): Row[] {
  if (!orderBy) return rows;
  const dir = orderBy.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = a[orderBy.field];
    const bv = b[orderBy.field];
    const aNull = av === null || av === undefined;
    const bNull = bv === null || bv === undefined;
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
    const as = String(av);
    const bs = String(bv);
    return (as < bs ? -1 : as > bs ? 1 : 0) * dir;
  });
}
