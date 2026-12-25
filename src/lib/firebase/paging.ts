import {
  collection,
  getAggregateFromServer,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  sum,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { firestore } from "./config";

export type PagedSource = {
  table: string;
  /** Exact values, or a list of up to 30 accepted values. */
  where?: Record<string, string | boolean | string[]>;
  /**
   * Must be set on every row: rows without it are left out. Together with
   * `where` it needs an index in firestore.indexes.json.
   */
  orderBy: string;
  ascending?: boolean;
  /** Only rows whose `orderBy` text starts with this (capitals matter). */
  prefix?: string;
  /** Only rows whose `orderBy` text is this or later, such as a date. */
  from?: string;
};

export type RowPage<T> = {
  rows: T[];
  /** Pass to `fetchPage` for the page after this one; null on the last page. */
  next: PageCursor | null;
};

type PageCursor =
  | { kind: "after"; doc: QueryDocumentSnapshot }
  | { kind: "rest"; rows: unknown[] };

function filtersOf(source: Pick<PagedSource, "where">): QueryConstraint[] {
  return Object.entries(source.where ?? {}).map(([column, value]) =>
    Array.isArray(value)
      ? where(column, "in", value)
      : where(column, "==", value),
  );
}

function rangeOf(
  source: Pick<PagedSource, "prefix" | "from"> & { orderBy?: string },
): QueryConstraint[] {
  if (!source.orderBy) return [];
  if (source.from) return [where(source.orderBy, ">=", source.from)];
  if (!source.prefix) return [];
  return [
    where(source.orderBy, ">=", source.prefix),
    where(source.orderBy, "<=", `${source.prefix}\uf8ff`),
  ];
}

/** The index for a query is still being built, minutes after going live. */
function isIndexMissing(err: unknown): boolean {
  return (err as { code?: string }).code === "failed-precondition";
}

/** Splits rows that are already in the browser. */
function pageFrom<T>(rows: T[], pageSize: number): RowPage<T> {
  const rest = rows.slice(pageSize);
  return {
    rows: rows.slice(0, pageSize),
    next: rest.length ? { kind: "rest", rows: rest } : null,
  };
}

/** One page of rows, sorted by the server. `Infinity` reads all of them. */
export async function fetchPage<T>(
  source: PagedSource,
  pageSize: number,
  cursor: PageCursor | null = null,
): Promise<RowPage<T>> {
  if (cursor?.kind === "rest") return pageFrom(cursor.rows as T[], pageSize);
  const table = collection(firestore, source.table);
  const filters = filtersOf(source);
  try {
    // One more than shown tells whether there is another page.
    const snap = await getDocs(
      query(
        table,
        ...filters,
        ...rangeOf(source),
        orderBy(source.orderBy, source.ascending ? "asc" : "desc"),
        ...(cursor ? [startAfter(cursor.doc)] : []),
        ...(Number.isFinite(pageSize) ? [limit(pageSize + 1)] : []),
      ),
    );
    const shown = snap.docs.slice(0, pageSize);
    return {
      rows: shown.map((d) => ({ id: d.id, ...d.data() }) as T),
      next:
        snap.docs.length > pageSize
          ? { kind: "after", doc: shown[shown.length - 1] }
          : null,
    };
  } catch (err) {
    if (!isIndexMissing(err)) throw err;
    const snap = await getDocs(query(table, ...filters));
    const direction = source.ascending ? 1 : -1;
    const sortKey = (row: Record<string, unknown>) =>
      String(row[source.orderBy] ?? "");
    const rows = snap.docs
      .map((d): Record<string, unknown> => ({ id: d.id, ...d.data() }))
      .filter(
        (row) =>
          sortKey(row).startsWith(source.prefix ?? "") &&
          sortKey(row) >= (source.from ?? ""),
      )
      .sort((a, b) => direction * sortKey(a).localeCompare(sortKey(b)));
    return pageFrom(rows as T[], pageSize);
  }
}

/** How many rows there are on all pages; null while the index is being built. */
export async function countRows(
  source: Omit<PagedSource, "orderBy"> & { orderBy?: string },
): Promise<number | null> {
  try {
    const snap = await getCountFromServer(
      query(
        collection(firestore, source.table),
        ...filtersOf(source),
        ...rangeOf(source),
      ),
    );
    return snap.data().count;
  } catch (err) {
    if (isIndexMissing(err)) return null;
    throw err;
  }
}

/** Adds up a number column on the server. */
export async function sumRows(
  source: Pick<PagedSource, "table" | "where">,
  column: string,
): Promise<number> {
  const matching = query(collection(firestore, source.table), ...filtersOf(source));
  try {
    const snap = await getAggregateFromServer(matching, { total: sum(column) });
    return snap.data().total;
  } catch (err) {
    if (!isIndexMissing(err)) throw err;
    const snap = await getDocs(matching);
    return snap.docs.reduce((total, d) => {
      const value: unknown = d.data()[column];
      return total + (typeof value === "number" ? value : 0);
    }, 0);
  }
}

export type PagedRows<T> = {
  rows: T[];
  loading: boolean;
  error: string | null;
  /** Zero-based. */
  page: number;
  pageSize: number;
  /** All matching rows; null until counted. */
  total: number | null;
  hasNext: boolean;
  goTo: (page: number) => void;
  /** Reads the page on screen again. */
  reload: () => Promise<void>;
};

/**
 * Shows a large collection one page at a time. Pass null to wait. A change of
 * `source` starts again at the first page.
 */
export function usePagedRows<T>(
  source: PagedSource | null,
  pageSize = 25,
): PagedRows<T> {
  const key = source ? JSON.stringify(source) : null;
  const [state, setState] = useState<{
    rows: T[];
    page: number;
    total: number | null;
    hasNext: boolean;
    loading: boolean;
    error: string | null;
  }>({
    rows: [],
    page: 0,
    total: null,
    hasNext: false,
    loading: true,
    error: null,
  });
  // cursors[n] starts page n; page 0 needs none.
  const cursors = useRef<Array<PageCursor | null>>([null]);
  const latest = useRef(0);

  async function show(page: number) {
    if (!source) return;
    const ticket = ++latest.current;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const [result, total] = await Promise.all([
        fetchPage<T>(source, pageSize, cursors.current[page] ?? null),
        countRows(source),
      ]);
      if (ticket !== latest.current) return;
      // The last row of a later page was moved or deleted meanwhile.
      if (!result.rows.length && page > 0) return show(page - 1);
      cursors.current = [...cursors.current.slice(0, page + 1), result.next];
      setState({
        rows: result.rows,
        page,
        total,
        hasNext: result.next !== null,
        loading: false,
        error: null,
      });
    } catch (err) {
      if (ticket !== latest.current) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "Could not load the list.",
      }));
    }
  }

  useEffect(() => {
    cursors.current = [null];
    setState((prev) => ({ ...prev, rows: [], page: 0, total: null, hasNext: false }));
    void show(0);
    return () => {
      latest.current += 1;
    };
    // `key` stands for `source`, which is a new object on every render.
  }, [key, pageSize]);

  return {
    ...state,
    pageSize,
    goTo: (page) => {
      if (page >= 0 && page < cursors.current.length) void show(page);
    },
    reload: () => show(state.page),
  };
}

const READ_STEP = 100;

/**
 * How many rows to read of a list that is searched and filtered in the browser:
 * the newest ones at first, all of them once the person searches or filters.
 */
export function useReadLimit(narrowed: boolean) {
  const [limitRows, setLimitRows] = useState(READ_STEP);
  useEffect(() => {
    if (narrowed) setLimitRows(Infinity);
  }, [narrowed]);
  const readMore = useCallback(() => setLimitRows((n) => n + READ_STEP), []);
  return { limit: narrowed ? Infinity : limitRows, readMore };
}

/**
 * Pages of rows that are already in the browser. With `hasOlder`, asks for more
 * a page before they run out.
 */
export function useLocalPages<T>(
  items: T[],
  options: {
    /** A change (of search or filters) goes back to the first page. */
    resetKey?: string;
    loading?: boolean;
    /** Rows not read yet. */
    hasOlder?: boolean;
    readMore?: () => void;
    /** All rows, when not all are read yet. */
    total?: number | null;
  } = {},
  pageSize = 25,
): PagedRows<T> {
  const { resetKey = "", loading = false, hasOlder = false, readMore } = options;
  const [wanted, setWanted] = useState(0);
  useEffect(() => setWanted(0), [resetKey]);

  const lastPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const page = Math.min(wanted, lastPage);
  const needsMore = hasOlder && !loading && (page + 2) * pageSize > items.length;
  useEffect(() => {
    if (needsMore) readMore?.();
  }, [needsMore, readMore]);

  return {
    rows: items.slice(page * pageSize, (page + 1) * pageSize),
    loading: page >= lastPage && (loading || hasOlder),
    error: null,
    page,
    pageSize,
    total: hasOlder ? (options.total ?? null) : items.length,
    hasNext: page < lastPage || hasOlder,
    goTo: setWanted,
    reload: async () => {},
  };
}
