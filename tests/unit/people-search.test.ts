import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/client", () => ({ firebaseClient: {} }));
vi.mock("@/lib/firebase/paging", () => ({ fetchPage: vi.fn() }));

const { nameSpellings } = await import("@/lib/people-search");

describe("nameSpellings", () => {
  it("covers the usual ways a name is stored", () => {
    expect(nameSpellings("amit ku")).toEqual(["amit ku", "Amit Ku", "AMIT KU"]);
    expect(nameSpellings("Asha")).toEqual(["Asha", "asha", "ASHA"]);
  });

  it("capitalises after dots, hyphens and apostrophes", () => {
    expect(nameSpellings("s.k. d'souza-rao")).toContain("S.K. D'Souza-Rao");
  });

  it("leaves names without capitals alone", () => {
    expect(nameSpellings("अमित")).toEqual(["अमित"]);
  });
});
