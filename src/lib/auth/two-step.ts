import {
  EmailAuthProvider,
  getMultiFactorResolver,
  multiFactor,
  reauthenticateWithCredential,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type TotpSecret,
  type User,
  type UserCredential,
} from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/config";

/**
 * 2-step login: after the password, a 6-digit code from an authenticator app.
 * Firebase keeps the setup and asks for the code itself, so a stolen password
 * is not enough on any page or API. It must be switched on once for the
 * project (README, "2-step login").
 */

type SecondStep = (code: string) => Promise<UserCredential>;

const digits = (code: string) => code.replace(/\D/g, "");

/** What a sign-in still needs after the right password, or null for any other error. */
export function secondStep(err: unknown): SecondStep | null {
  if ((err as { code?: string }).code !== "auth/multi-factor-auth-required") return null;
  const resolver = getMultiFactorResolver(firebaseAuth, err as MultiFactorError);
  const factor = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!factor) return null;
  return (code) =>
    resolver.resolveSignIn(
      TotpMultiFactorGenerator.assertionForSignIn(factor.uid, digits(code)),
    );
}

const appFactor = (user: User) =>
  multiFactor(user).enrolledFactors.find(
    (f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID,
  );

export const hasTwoStep = (user: User) => Boolean(appFactor(user));

const passwordOf = (user: User, password: string) =>
  EmailAuthProvider.credential(user.email ?? "", password);

/** Checks the password and makes the key that the authenticator app needs. */
export async function startTwoStep(user: User, password: string): Promise<TotpSecret> {
  await reauthenticateWithCredential(user, passwordOf(user, password));
  return TotpMultiFactorGenerator.generateSecret(await multiFactor(user).getSession());
}

/** On from here: the code shows that the authenticator app has the key. */
export async function finishTwoStep(user: User, secret: TotpSecret, code: string): Promise<void> {
  await multiFactor(user).enroll(
    TotpMultiFactorGenerator.assertionForEnrollment(secret, digits(code)),
    "Authenticator App",
  );
}

export async function turnOffTwoStep(user: User, password: string, code: string): Promise<void> {
  try {
    await reauthenticateWithCredential(user, passwordOf(user, password));
  } catch (err) {
    const next = secondStep(err);
    if (!next) throw err;
    await next(code);
  }
  const factor = appFactor(user);
  if (factor) await multiFactor(user).unenroll(factor);
}
