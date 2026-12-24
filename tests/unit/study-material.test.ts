import { afterEach, describe, expect, it, vi } from "vitest";
import type { StudyMaterialItem } from "@/lib/study-material";

vi.mock("@/lib/firebase/client", () => ({ firebaseClient: {} }));
vi.mock("@/lib/firebase/config", () => ({
  firebaseAuth: { currentUser: { getIdToken: async () => "token" } },
  firebaseFunctionsBaseUrl: "https://server.test",
}));

const { fetchStudyMaterialFile } = await import("@/lib/study-material");

const item: StudyMaterialItem = {
  id: "guide",
  name: "Guide.pdf",
  type: "file",
  mimeType: "",
  size: 3,
  url: null,
};
const link = "https://files.test/guide";

/** The server and the file storage, each as one function. */
function start(server: (link: boolean) => Response, storage: () => Response) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    init.signal?.throwIfAborted();
    if (url === link) {
      calls.push("storage");
      expect(init.headers).toBeUndefined();
      return storage();
    }
    const body = JSON.parse(String(init.body)) as { link: boolean };
    calls.push(body.link ? "server, link" : "server, file");
    return server(body.link);
  });
  return calls;
}

const file = (text: string) =>
  new Response(text, { headers: { "Content-Type": "application/octet-stream" } });

afterEach(() => vi.unstubAllGlobals());

describe("fetchStudyMaterialFile", () => {
  it("reads the file straight from storage", async () => {
    const calls = start(() => Response.json({ url: link }), () => file("pdf"));
    const blob = await fetchStudyMaterialFile("me", item);
    expect(await blob.text()).toBe("pdf");
    expect(blob.type).toBe("application/pdf");
    expect(calls).toEqual(["server, link", "storage"]);
  });

  it("takes the file when the server sends it instead of a link", async () => {
    const calls = start(() => file("slides"), () => file("wrong"));
    expect(await (await fetchStudyMaterialFile("me", item)).text()).toBe("slides");
    expect(calls).toEqual(["server, link"]);
  });

  it("asks the server for the file when storage cannot be reached", async () => {
    for (const storage of [
      () => new Response("expired", { status: 400 }),
      () => {
        throw new TypeError("Failed to fetch");
      },
    ]) {
      const calls = start((l) => (l ? Response.json({ url: link }) : file("pdf")), storage);
      expect(await (await fetchStudyMaterialFile("me", item)).text()).toBe("pdf");
      expect(calls).toEqual(["server, link", "storage", "server, file"]);
    }
  });

  it("stops when the reader closes the file", async () => {
    const closed = new AbortController();
    const calls = start(
      () => {
        closed.abort();
        return Response.json({ url: link });
      },
      () => file("pdf"),
    );
    await expect(fetchStudyMaterialFile("me", item, closed.signal)).rejects.toThrow();
    expect(calls).toEqual(["server, link"]);
  });

  it("shows why a file is refused", async () => {
    start(() => Response.json({ error: "This file is not available to you." }, { status: 404 }), () => file(""));
    await expect(fetchStudyMaterialFile("me", item)).rejects.toThrow("not available to you");
  });
});
