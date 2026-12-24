import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAutosaver,
  dropDraft,
  keepDraft,
  newerDraft,
  type SaveState,
} from "@/lib/evaluations/autosave";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("autosave", () => {
  function start(save: (value: string) => Promise<void>) {
    const states: SaveState[] = [];
    const saver = createAutosaver({ save, onState: (s) => states.push(s) });
    return { saver, states };
  }

  it("saves the last value once, after a pause", async () => {
    const save = vi.fn(async (_: string) => {});
    const { saver, states } = start(save);
    saver.change("a");
    saver.change("ab");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save.mock.calls).toEqual([["ab"]]);
    expect(states.at(-1)).toBe("saved");
  });

  it("does not wait for a pause that never comes", async () => {
    const save = vi.fn(async (_: string) => {});
    const { saver } = start(save);
    for (let i = 0; i < 20; i += 1) {
      saver.change(`text ${i}`);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(save).toHaveBeenCalled();
  });

  it("keeps one save at a time and then saves what changed meanwhile", async () => {
    const done: Array<() => void> = [];
    const save = vi.fn((_: string) => new Promise<void>((ok) => done.push(ok)));
    const { saver, states } = start(save);
    saver.change("first");
    await vi.advanceTimersByTimeAsync(1500);
    saver.change("second");
    await vi.advanceTimersByTimeAsync(7000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("offline");
    done[0]();
    await vi.advanceTimersByTimeAsync(1500);
    expect(save.mock.calls).toEqual([["first"], ["second"]]);
    done[1]();
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe("saved");
  });

  it("tries again after a failure, with the newest value", async () => {
    const save = vi
      .fn(async (_: string) => {})
      .mockRejectedValueOnce(Object.assign(new Error("offline"), { code: "unavailable" }));
    const { saver, states } = start(save);
    saver.change("answer");
    await vi.advanceTimersByTimeAsync(1500);
    expect(states.at(-1)).toBe("offline");
    await vi.advanceTimersByTimeAsync(9000);
    expect(save.mock.calls).toEqual([["answer"], ["answer"]]);
    expect(states.at(-1)).toBe("saved");
  });

  it("stops when the server refuses", async () => {
    const save = vi.fn(async (_: string) => {
      throw Object.assign(new Error("no"), { code: "permission-denied" });
    });
    const { saver, states } = start(save);
    saver.change("answer");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("refused");
  });
});

describe("answers kept in the browser", () => {
  const answers = [{ questionId: "q-1", selectedOption: 2 }];

  it("are used only while they are newer than the saved ones", () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
      removeItem: (k: string) => void stored.delete(k),
    });
    vi.setSystemTime("2026-12-23T10:00:00Z");
    keepDraft("e1", answers);
    expect(newerDraft("e1", "2026-12-23T09:59:00.000Z")).toEqual(answers);
    expect(newerDraft("e1", "2026-12-23T10:01:00.000Z")).toBeNull();
    expect(newerDraft("e2", null)).toBeNull();
    dropDraft("e1");
    expect(newerDraft("e1", null)).toBeNull();
  });

  it("are done without when the browser has no storage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => keepDraft("e1", answers)).not.toThrow();
    expect(newerDraft("e1", null)).toBeNull();
  });
});
