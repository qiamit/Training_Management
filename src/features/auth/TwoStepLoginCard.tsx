import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { sendEmailVerification, type TotpSecret, type User } from "firebase/auth";
import { Panel } from "@/components/dashboard-shell";
import { InfoHint } from "@/components/info-hint";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { finishTwoStep, hasTwoStep, startTwoStep, turnOffTwoStep } from "@/lib/auth/two-step";
import { BRAND } from "@/lib/brand";
import { qrPath } from "@/lib/qr";

/** The signed-in person's own 2-step login: turn on with an authenticator app, or off. */
export function TwoStepLoginCard({ user }: { user: User }) {
  const [on, setOn] = useState(() => hasTwoStep(user));
  const [verified, setVerified] = useState(user.emailVerified);
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // The email may have been verified, or 2-step login changed, on another device.
  useEffect(() => {
    let current = true;
    user.reload().then(
      () => {
        if (!current) return;
        setOn(hasTwoStep(user));
        setVerified(user.emailVerified);
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [user]);

  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setMessage(await work());
      setPassword("");
      setCode("");
    } catch (err) {
      const text = err instanceof Error ? err.message : "Please try again.";
      setError(
        text.includes("operation-not-allowed")
          ? "2-step login is not switched on for this project yet. See the README, 2-step login."
          : authErrorMessage(text),
      );
    } finally {
      setBusy(false);
    }
  }

  const submit = (work: () => Promise<string | null>) => (e: FormEvent) => {
    e.preventDefault();
    void run(work);
  };

  const passwordField = (
    <Field label="Your Password">
      <input
        type="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className={INPUT}
      />
    </Field>
  );
  const codeField = (
    <Field label="6-Digit Code">
      <input
        type="text"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className={INPUT}
      />
    </Field>
  );

  return (
    <Panel className="max-w-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          2-Step Login
          <InfoHint label="About 2-step login">
            After your password, sign-in asks for a 6-digit code from an authenticator app on your
            phone, such as Google Authenticator. Someone who learns your password still cannot get
            in. It is only for your own account.
          </InfoHint>
        </h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            on ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"
          }`}
        >
          {on ? "On" : "Off"}
        </span>
      </div>

      {on ? (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={submit(async () => {
            await turnOffTwoStep(user, password, code);
            setOn(false);
            return "2-step login is off.";
          })}
        >
          {passwordField}
          {codeField}
          <button type="submit" disabled={busy} className={`${SECONDARY} sm:col-span-2`}>
            {busy ? "Please Wait…" : "Turn Off"}
          </button>
        </form>
      ) : !verified ? (
        <div className="mt-4 grid gap-3">
          <p className="text-sm text-ink">
            Verify your email address {user.email} first, then open this page again.
          </p>
          <button
            type="button"
            disabled={busy}
            className={PRIMARY}
            onClick={() =>
              void run(async () => {
                await sendEmailVerification(user);
                return `Verification link sent to ${user.email}.`;
              })
            }
          >
            {busy ? "Sending…" : "Send Verification Link"}
          </button>
        </div>
      ) : secret ? (
        <form
          className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]"
          onSubmit={submit(async () => {
            await finishTwoStep(user, secret, code);
            setSecret(null);
            setOn(true);
            return "2-step login is on. The next sign-in asks for a code.";
          })}
        >
          <SetupQr uri={secret.generateQrCodeUrl(user.email ?? "", BRAND.tradingAs)} />
          <div className="grid content-start gap-3">
            <div className="text-xs font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                Setup Key
                <InfoHint label="About the setup key">
                  Scan the code with the authenticator app, or type this key into it. Keep the key
                  somewhere safe, such as a password manager: with it you can set up a new phone.
                  It is not shown again.
                </InfoHint>
              </span>
              <p className="mt-1 font-mono text-sm font-normal break-all text-ink">
                {secret.secretKey.replace(/(.{4})(?=.)/g, "$1 ")}
              </p>
            </div>
            {codeField}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={PRIMARY}>
                {busy ? "Please Wait…" : "Confirm"}
              </button>
              <button
                type="button"
                disabled={busy}
                className={SECONDARY}
                onClick={() => {
                  setSecret(null);
                  setCode("");
                  setError(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      ) : (
        <form
          className="mt-4 grid gap-3"
          onSubmit={submit(async () => {
            setSecret(await startTwoStep(user, password));
            return null;
          })}
        >
          {passwordField}
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? "Please Wait…" : "Turn On"}
          </button>
        </form>
      )}

      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
    </Panel>
  );
}

const INPUT = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal";
const PRIMARY =
  "justify-self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";
const SECONDARY =
  "justify-self-start rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      {children}
    </label>
  );
}

/** Drawn in the browser: the key in it must not go to an outside service. */
function SetupQr({ uri }: { uri: string }) {
  const { size, path } = useMemo(() => qrPath(uri, "M"), [uri]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code for the authenticator app"
      className="h-48 w-48 rounded-lg border border-line bg-white"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
