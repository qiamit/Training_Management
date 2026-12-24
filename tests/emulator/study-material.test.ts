import { createRequire } from "node:module";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NOW, organization, profile, PROJECT_ID, seed, startRules } from "./setup";

// The built Cloud Function, on the emulator database and files.
process.env.GCLOUD_PROJECT = PROJECT_ID;
const load = createRequire(import.meta.url);
const { handleStudyMaterial } = load("../../functions/lib/handlers/studyMaterial.js") as {
  handleStudyMaterial(req: unknown, res: unknown): Promise<void>;
};
const { adminBucket } = load("../../functions/lib/firebaseAdmin.js") as {
  adminBucket: {
    file(path: string): { save(content: string): Promise<void> };
    storage: {
      authClient: {
        getCredentials(): Promise<{ client_email: string }>;
        sign(content: string): Promise<string>;
      };
    };
  };
};
const { default: express } = (await import(
  load.resolve("express", { paths: [load.resolve("../../functions/lib/index.js")] })
)) as { default: () => ExpressApp };
type ExpressApp = {
  use(...handlers: unknown[]): void;
  listen(port: number, host: string, done: () => void): Server;
};
type Server = { address(): { port: number }; close(): void };

let env: RulesTestEnvironment;
let server: Server;
let address = "";
const tokens: Record<string, string> = {};
const uids: Record<string, string> = {};

beforeAll(async () => {
  env = await startRules();
  const app = initializeApp({ apiKey: "test", projectId: PROJECT_ID }, "study-material");
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  for (const name of ["learner", "outsider", "switchedoff"]) {
    const email = `${name}-${Date.now()}@example.test`;
    const { user } = await createUserWithEmailAndPassword(auth, email, "Password-123");
    tokens[name] = await user.getIdToken();
    uids[name] = user.uid;
  }
  await deleteApp(app);
  await new Promise<void>((done) => {
    const web = express();
    web.use((express as unknown as { json(): unknown }).json());
    web.use(handleStudyMaterial);
    server = web.listen(0, "127.0.0.1", done);
  });
  address = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  server.close();
  await env.cleanup();
});
afterEach(() => vi.restoreAllMocks());

const slides = `<p>Trainer note:</p><script>const slides = [{"title":"One","notes":"secret"}];
const start = 0;</script>`;

beforeEach(async () => {
  await env.clearFirestore();
  const asset = (id: string, extra = {}) => ({
    id,
    programme_id: "iso",
    category: "matter_files",
    source_type: "file",
    file_name: `${id}.pdf`,
    mime_type: "application/pdf",
    storage_path: `iso/${id}.pdf`,
    shared_with_learners: true,
    created_at: NOW,
    ...extra,
  });
  await seed(env, {
    "organizations/acme": organization("acme", "tenant"),
    [`profiles/${uids.learner}`]: profile(uids.learner, "org_employee", "acme"),
    [`profiles/${uids.outsider}`]: profile(uids.outsider, "org_employee", "acme"),
    [`profiles/${uids.switchedoff}`]: profile(uids.switchedoff, "org_employee", "acme", {
      is_active: false,
    }),
    "training_programmes/iso": { id: "iso", title: "ISO 9001", created_at: NOW },
    "training_requests/training": {
      id: "training",
      programme_id: "iso",
      status: "scheduled",
      employee_ids: [uids.learner, uids.switchedoff],
      created_at: NOW,
    },
    "programme_training_assets/guide": asset("guide"),
    "programme_training_assets/private": asset("private", { shared_with_learners: false }),
    "programme_training_assets/paper": asset("paper", { category: "question_paper" }),
    "programme_training_assets/deck": asset("deck", {
      category: "presentation",
      file_name: "deck.html",
      mime_type: "text/html",
      storage_path: "iso/deck.html",
    }),
  });
  for (const name of ["guide", "private", "paper"]) {
    await adminBucket.file(`training-assets/iso/${name}.pdf`).save(`the ${name} file`);
  }
  await adminBucket.file("training-assets/iso/deck.html").save(slides);
});

/** As on the live server, where the service account may sign links. */
function allowLinks() {
  const { authClient } = adminBucket.storage;
  vi.spyOn(authClient, "getCredentials").mockResolvedValue({ client_email: "server@example.test" });
  vi.spyOn(authClient, "sign").mockResolvedValue("c2lnbmF0dXJl");
}

function open(name: string, assetId: string, link?: boolean) {
  return fetch(address, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[name]}` },
    body: JSON.stringify({ userId: uids[name], assetId, link }),
  });
}

describe("opening study material", () => {
  it("a learner gets a link that opens only this file, for five minutes", async () => {
    allowLinks();
    const res = await open("learner", "guide", true);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const link = new URL(url);
    expect(link.pathname).toBe("/training-management-8b88e.firebasestorage.app/training-assets/iso/guide.pdf");
    expect(Number(link.searchParams.get("X-Goog-Expires"))).toBeLessThanOrEqual(300);
    expect(link.searchParams.get("response-content-disposition")).toBe("attachment");
    expect(await (await fetch(url)).text()).toBe("the guide file");
  });

  it("the file itself comes when no link was asked for or can be made", async () => {
    vi.spyOn(adminBucket.storage.authClient, "getCredentials").mockRejectedValue(
      new Error("Permission 'iam.serviceAccounts.signBlob' denied"),
    );
    for (const link of [true, false, undefined]) {
      const res = await open("learner", "guide", link);
      expect(res.headers.get("Content-Type")).toBe("application/octet-stream");
      expect(await res.text()).toBe("the guide file");
    }
  });

  it("slides never get a link, because it would show the trainer notes", async () => {
    allowLinks();
    const res = await open("learner", "deck", true);
    expect(res.headers.get("Content-Type")).toBe("application/octet-stream");
    const html = await res.text();
    expect(html).toContain("One");
    expect(html).not.toContain("secret");
  });

  it("nobody gets a link to a file that is not theirs to open", async () => {
    allowLinks();
    for (const [name, assetId, status] of [
      ["learner", "private", 404],
      ["learner", "paper", 404],
      ["learner", "missing", 404],
      ["outsider", "guide", 404],
      ["switchedoff", "guide", 403],
    ] as const) {
      const res = await open(name, assetId, true);
      expect([name, assetId, res.status]).toEqual([name, assetId, status]);
      expect(await res.json()).not.toHaveProperty("url");
    }
  });
});
