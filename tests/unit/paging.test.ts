import { beforeEach, describe, expect, it, vi } from "vitest";

// While a new index is still being built, Firestore refuses sorted queries.
type Constraint = { type: string };
const { rows } = vi.hoisted(() => ({
  rows: Array.from({ length: 7 }, (_, i) => ({
    id: `r${i}`,
    data: () => ({ code: `${i % 2 ? "B" : "A"}${i}` }),
  })),
}));
vi.mock("@/lib/firebase/config", () => ({ firestore: {} }));
vi.mock("firebase/firestore", () => ({
  collection: () => ({}),
  query: (_table: unknown, ...constraints: Constraint[]) => constraints,
  where: (_column: string, op: string) => ({ type: op }),
  orderBy: () => ({ type: "orderBy" }),
  limit: () => ({ type: "limit" }),
  startAfter: () => ({ type: "startAfter" }),
  getDocs: vi.fn(async (constraints: Constraint[]) => {
    if (constraints.some((c) => c.type !== "==")) {
      throw Object.assign(new Error("index"), { code: "failed-precondition" });
    }
    return { docs: rows };
  }),
}));

const { getDocs } = await import("firebase/firestore");
const { fetchPage } = await import("@/lib/firebase/paging");

describe("a list whose index is not ready", () => {
  beforeEach(() => {
    vi.mocked(getDocs).mockClear();
  });

  it("is sorted and paged in the browser", async () => {
    const source = { table: "t", where: { status: "done" }, orderBy: "code" };
    const seen: string[] = [];
    let page = await fetchPage<{ code: string }>(source, 3);
    seen.push(...page.rows.map((r) => r.code));
    while (page.next) {
      page = await fetchPage(source, 3, page.next);
      seen.push(...page.rows.map((r) => r.code));
    }
    expect(seen).toEqual(["B5", "B3", "B1", "A6", "A4", "A2", "A0"]);
    // The refused query and the unsorted one; later pages need no reading.
    expect(getDocs).toHaveBeenCalledTimes(2);
  });

  it("still finds rows by the start of the text", async () => {
    const page = await fetchPage<{ code: string }>(
      { table: "t", orderBy: "code", ascending: true, prefix: "B" },
      10,
    );
    expect(page.rows.map((r) => r.code)).toEqual(["B1", "B3", "B5"]);
  });

  it("still leaves out rows before a given one, such as past dates", async () => {
    const page = await fetchPage<{ code: string }>(
      { table: "t", orderBy: "code", ascending: true, from: "A6" },
      10,
    );
    expect(page.rows.map((r) => r.code)).toEqual(["A6", "B1", "B3", "B5"]);
  });

  it("passes other errors on", async () => {
    vi.mocked(getDocs).mockRejectedValueOnce(new Error("offline"));
    await expect(fetchPage({ table: "t", orderBy: "code" }, 3)).rejects.toThrow("offline");
  });
});
