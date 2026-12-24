import { createHmac } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

/**
 * The Auth emulator has no authenticator-app codes, so this stands in for that
 * part of Google's service, in front of the emulator. It checks the codes as an
 * authenticator app makes them (RFC 6238); passwords stay the emulator's work.
 */
const KEY = "JBSWY3DPEHPK3PXP";
const realFetch = globalThis.fetch;
let enrolled = false;
let tokens: Record<string, string> = {};

function codeAt(ms: number) {
  const bits = [...KEY].map((c) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"),
  );
  const key = Buffer.from((bits.join("").match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(ms / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const at = hash[19] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const rightCode = () => codeAt(Date.now());

const mfaInfo = [{ mfaEnrollmentId: "app", displayName: "Authenticator App", totpInfo: {} }];
const refuse = (message: string) => Response.json({ error: { code: 400, message } }, { status: 400 });

vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
  const path = new URL(url).pathname;
  const body = () => JSON.parse(init.body) as Record<string, Record<string, string>>;
  if (path.endsWith("/mfaEnrollment:start")) {
    return Response.json({
      totpSessionInfo: {
        sharedSecretKey: KEY,
        verificationCodeLength: 6,
        hashingAlgorithm: "SHA1",
        periodSec: 30,
        sessionInfo: "session",
        finalizeEnrollmentTime: new Date(Date.now() + 300_000).toISOString(),
      },
    });
  }
  if (path.endsWith("/mfaEnrollment:finalize") || path.endsWith("/mfaSignIn:finalize")) {
    const now = Date.now();
    if (![codeAt(now), codeAt(now - 30_000)].includes(body().totpVerificationInfo.verificationCode)) {
      return refuse("INVALID_CODE");
    }
    enrolled = true;
    return Response.json(tokens);
  }
  if (path.endsWith("/mfaEnrollment:withdraw")) {
    enrolled = false;
    return Response.json(tokens);
  }
  const answer = await realFetch(url, init as RequestInit);
  if (!answer.ok || !/accounts:(lookup|signInWithPassword)$/.test(path)) return answer;
  const data = await answer.json();
  if (path.endsWith("lookup")) {
    if (enrolled) data.users[0].mfaInfo = mfaInfo;
    return Response.json(data);
  }
  tokens = { idToken: data.idToken, refreshToken: data.refreshToken };
  return Response.json(
    enrolled
      ? { localId: data.localId, email: data.email, mfaPendingCredential: "pending", mfaInfo }
      : data,
  );
});

// After the stand-in: Firebase keeps the fetch it finds when it loads.
const { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } = await import(
  "firebase/auth"
);
const { firebaseAuth, usingEmulators } = await import("@/lib/firebase/config");
const { finishTwoStep, hasTwoStep, secondStep, startTwoStep, turnOffTwoStep } = await import(
  "@/lib/auth/two-step"
);
if (!usingEmulators) throw new Error("The app is not pointed at the emulators.");

const PASSWORD = "Test!2026pass";
let email = "";

const signIn = (password = PASSWORD) => signInWithEmailAndPassword(firebaseAuth, email, password);

beforeEach(async () => {
  enrolled = false;
  email = `${crypto.randomUUID()}@example.test`;
  await createUserWithEmailAndPassword(firebaseAuth, email, PASSWORD);
  await signIn();
});
afterAll(async () => {
  await signOut(firebaseAuth);
  vi.unstubAllGlobals();
});

async function turnOn() {
  const user = firebaseAuth.currentUser!;
  const secret = await startTwoStep(user, PASSWORD);
  expect(secret.generateQrCodeUrl(email, "QICTPL")).toContain(`secret=${KEY}`);
  await finishTwoStep(user, secret, rightCode());
  return user;
}

it("turning it on takes the password and a right code", async () => {
  const user = firebaseAuth.currentUser!;
  await expect(startTwoStep(user, "wrong-password")).rejects.toThrow(/wrong-password|invalid-credential/);
  const secret = await startTwoStep(user, PASSWORD);
  await expect(finishTwoStep(user, secret, codeAt(0))).rejects.toThrow(/invalid-verification-code/);
  expect(hasTwoStep(user)).toBe(false);
  await turnOn();
  expect(hasTwoStep(user)).toBe(true);
});

it("the next sign-in needs the code, and a wrong one can be tried again", async () => {
  await turnOn();
  await signOut(firebaseAuth);

  const err = await signIn().catch((e: unknown) => e);
  expect(firebaseAuth.currentUser).toBeNull();
  const enterCode = secondStep(err);
  await expect(enterCode?.("000 000")).rejects.toThrow(/invalid-verification-code/);
  expect(firebaseAuth.currentUser).toBeNull();
  const code = rightCode();
  await enterCode?.(`${code.slice(0, 3)} ${code.slice(3)}`);
  expect(firebaseAuth.currentUser?.email).toBe(email);
});

it("a wrong password asks for no code", async () => {
  await turnOn();
  await signOut(firebaseAuth);
  expect(secondStep(await signIn("wrong-password").catch((e: unknown) => e))).toBeNull();
});

it("turning it off takes both, and then the password is enough again", async () => {
  const user = await turnOn();
  await expect(turnOffTwoStep(user, PASSWORD, "000000")).rejects.toThrow(/invalid-verification-code/);
  expect(hasTwoStep(user)).toBe(true);
  await turnOffTwoStep(user, PASSWORD, rightCode());
  expect(hasTwoStep(user)).toBe(false);
  await signOut(firebaseAuth);
  await signIn();
  expect(firebaseAuth.currentUser?.email).toBe(email);
});
