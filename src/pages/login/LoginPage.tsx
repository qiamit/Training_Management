import { type FormEvent, useEffect, useState } from "react";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { BrandLockup } from "@/components/brand-mark";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { useAuth, type SignInResult } from "@/features/auth/AuthProvider";
import {
  TRAINING_PARAM,
  forgetTraining,
  landingPathForRole,
  portalTakesTraining,
  recallTraining,
  rememberTraining,
  roleTakesTraining,
  useTrainingLookup,
  withTraining,
} from "@/features/join-training/chosen-training";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { BRAND } from "@/lib/brand";
import { formatDate } from "@/lib/format-date";
import { firebaseAuth, firebaseClient } from "@/lib/firebase/client";
import {
  LOGIN_ROLES,
  roleConfigMap,
  type LoginRole,
  type SignupField,
} from "@/lib/auth/roles";

function isLoginRole(value: string | undefined): value is LoginRole {
  return !!value && (LOGIN_ROLES as readonly string[]).includes(value);
}

const portalQuotes: Record<LoginRole, { quote: string; author: string }> = {
  "quality-international": {
    quote:
      "Quality is not an act, it is a habit — build it into every training you deliver.",
    author: "Aristotle (adapted)",
  },
  trainer: {
    quote:
      "Teaching is the highest form of understanding — prepare every session with care.",
    author: "Aristotle (adapted)",
  },
  organization: {
    quote:
      "Train people well enough so they can leave. Treat them well enough so they don't want to.",
    author: "Richard Branson",
  },
  individual: {
    quote:
      "Live as if you were to die tomorrow. Learn as if you were to live forever.",
    author: "Mahatma Gandhi",
  },
};

export function LoginPage() {
  const { role: roleParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    signIn,
    signUp,
    resetPassword,
    profile,
    session,
    assertPortalAccess,
    loading,
  } = useAuth();

  const portal = isLoginRole(roleParam) ? roleParam : null;
  const config = portal ? roleConfigMap[portal] : null;
  const inviteToken = searchParams.get("invite") ?? "";
  const initialMode =
    portal === "trainer"
      ? "login"
      : searchParams.get("mode") === "signup" || inviteToken
        ? "signup"
        : "login";

  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [form, setForm] = useState<Record<string, string>>(() => {
    const base: Record<string, string> = { inviteToken };
    if (portal === "organization") {
      base.industry = "testing_laboratory";
      base.employeeCount = "1-50";
      base.country = "India";
    }
    return base;
  });
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [companyName, setCompanyName] = useState<string>(BRAND.shortName);
  const [contactEmail, setContactEmail] = useState<string | null>(BRAND.email);
  const isTrainerPortal = portal === "trainer";

  // Training picked on the website, kept through signup and sign-in.
  const [recalledRef, setRecalledRef] = useState(recallTraining);
  const trainingParam = searchParams.get(TRAINING_PARAM);
  const trainingRef =
    portalTakesTraining(portal) && !inviteToken
      ? trainingParam || recalledRef
      : null;
  const trainingLookup = useTrainingLookup(trainingRef);
  const chosenTraining =
    trainingLookup?.status === "found" ? trainingLookup.training : null;
  const signedInRole = session ? profile?.role : undefined;

  useEffect(() => {
    if (signedInRole && !roleTakesTraining(signedInRole)) {
      forgetTraining();
    } else if (trainingRef && trainingParam) {
      rememberTraining(trainingRef);
    }
  }, [signedInRole, trainingParam, trainingRef]);

  function removeChosenTraining() {
    forgetTraining();
    setRecalledRef(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(TRAINING_PARAM);
        return next;
      },
      { replace: true },
    );
  }

  const [resettingPassword, setResettingPassword] = useState(false);
  // Set once the password was right and the account asks for its second step.
  const [enterCode, setEnterCode] = useState<SignInResult["enterCode"]>();

  useEffect(() => {
    setMode(initialMode);
    setEnterCode(undefined);
    setError(null);
    setMessage(null);
    setForm(() => {
      const base: Record<string, string> = { inviteToken };
      if (portal === "organization") {
        base.industry = "testing_laboratory";
        base.employeeCount = "1-50";
        base.country = "India";
      }
      return base;
    });
  }, [portal, initialMode, inviteToken]);

  useEffect(() => {
    let cancelled = false;
    void firebaseClient
      .from("organizations")
      .select("name, contact_email")
      .eq("type", "platform")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const row = data as {
          name?: string;
          contact_email?: string | null;
        } | null;
        const name = row?.name?.trim();
        if (name) setCompanyName(name);
        const email = row?.contact_email?.trim();
        if (email) setContactEmail(email);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isTrainerPortal && mode === "signup") {
      setMode("login");
    }
  }, [isTrainerPortal, mode]);

  if (!portal || !config) {
    return <Navigate to="/" replace />;
  }

  const activePortal = portal;
  const activeConfig = config;

  if (!loading && session && profile) {
    if (
      activePortal === "quality-international" &&
      profile.role === "trainer"
    ) {
      return <Navigate to="/login/trainer" replace />;
    }
    const isActiveApproved =
      profile.approval_status === "approved" && profile.is_active === true;
    const gate = assertPortalAccess(activePortal);
    if (
      !gate ||
      (isActiveApproved &&
        activePortal === "organization" &&
        profile.role === "org_employee")
    ) {
      return <Navigate to={landingPathForRole(profile.role, trainingRef)} replace />;
    }
  }

  async function onForgotPassword() {
    setError(null);
    setMessage(null);
    setResettingPassword(true);
    try {
      const res = await resetPassword(form.email ?? "");
      if (res.error) setError(res.error);
      if (res.message) setMessage(res.message);
    } finally {
      setResettingPassword(false);
    }
  }

  const continuePath = trainingRef
    ? withTraining(`/login/${activePortal}`, trainingRef)
    : undefined;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const result = enterCode
          ? await enterCode(form.code ?? "")
          : await signIn(form.email ?? "", form.password ?? "", continuePath);
        if (result.enterCode) {
          setEnterCode(() => result.enterCode);
          return;
        }
        if (result.error) {
          setError(authErrorMessage(result.error));
          return;
        }

        const user = firebaseAuth.currentUser;
        if (!user) {
          setError("Sign-in succeeded but session was not established.");
          return;
        }

        const p = result.profile ?? null;
        if (!p) {
          setError("Profile not found. Contact support.");
          await firebaseAuth.signOut();
          return;
        }
        if (p.approval_status === "pending") {
          setError("Your account is pending approval by a super admin.");
          await firebaseAuth.signOut();
          return;
        }
        if (p.approval_status === "rejected") {
          setError("Your account was rejected.");
          await firebaseAuth.signOut();
          return;
        }
        if (!p.is_active) {
          setError("Your account is inactive. Contact Quality International.");
          await firebaseAuth.signOut();
          return;
        }

        const allowed = roleConfigMap[activePortal].allowedAppRoles;
        if (!allowed.includes(p.role)) {
          setError("You are not authorized for this login portal.");
          await firebaseAuth.signOut();
          return;
        }

        if (activePortal === "quality-international" && p.role === "trainer") {
          setError(
            "Trainers must use Trainer Login. Open Login → Trainer Login from the home page.",
          );
          await firebaseAuth.signOut();
          return;
        }

        navigate(landingPathForRole(p.role, trainingRef));
      } else {
        const payload: Record<string, string> = {
          ...form,
          inviteToken: form.inviteToken || inviteToken,
        };

        if (
          payload.confirmPassword !== undefined &&
          payload.password !== payload.confirmPassword
        ) {
          setError("Password and Retype Password do not match.");
          return;
        }
        if ((payload.password?.length ?? 0) < 8) {
          setError("Password must be at least 8 characters.");
          return;
        }

        const signupPortal: LoginRole = activePortal;

        const result = await signUp(signupPortal, payload, continuePath);
        if (result.error) {
          setError(authErrorMessage(result.error));
          return;
        }
        setMessage(result.message ?? "Account created.");
        if (result.message?.includes("signed in")) {
          const user = firebaseAuth.currentUser;
          if (user) {
            const { data: p } = await firebaseClient
              .from("profiles")
              .select("*")
              .eq("id", user.uid)
              .maybeSingle();
            if (p) {
              navigate(landingPathForRole(p.role, trainingRef));
              return;
            }
          }
          navigate(activeConfig.dashboardPath);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  const inviteFields: SignupField[] = [
    {
      name: "fullName",
      label: "Full Name",
      type: "text",
      required: true,
      placeholder: "Your full name",
    },
    {
      name: "email",
      label: "Work Email",
      type: "email",
      required: true,
      placeholder: "you@company.com",
    },
    {
      name: "mobile",
      label: "Mobile",
      type: "tel",
      required: true,
      placeholder: "+91 …",
    },
    {
      name: "password",
      label: "Password",
      type: "password",
      required: true,
      placeholder: "Minimum 8 characters",
      fullWidth: true,
    },
    {
      name: "inviteToken",
      label: "Invite Token",
      type: "text",
      required: true,
      placeholder: "Invite token",
      fullWidth: true,
      helpText: "Provided by your organization admin.",
    },
  ];

  const loginFields: SignupField[] = [
    {
      name: "email",
      label: "Email",
      type: "email",
      required: true,
      placeholder: "you@example.com",
      fullWidth: true,
    },
    {
      name: "password",
      label: "Password",
      type: "password",
      required: true,
      placeholder: "Your password",
      fullWidth: true,
    },
  ];

  const codeFields: SignupField[] = [
    {
      name: "code",
      label: "6-Digit Code",
      type: "text",
      required: true,
      placeholder: "123456",
      fullWidth: true,
      helpText:
        "Open the authenticator app on your phone and enter the code it shows for this account.",
    },
  ];

  const fields =
    mode === "login"
      ? enterCode
        ? codeFields
        : loginFields
      : inviteToken || form.inviteToken
        ? inviteFields
        : activeConfig.signupFields;

  const isOrgSignup =
    activePortal === "organization" && mode === "signup" && !inviteToken;

  const spanClass: Record<1 | 2 | 3 | 4 | 6 | 12, string> = {
    1: "lg:col-span-1",
    2: "lg:col-span-2",
    3: "lg:col-span-3",
    4: "lg:col-span-4",
    6: "lg:col-span-6",
    12: "lg:col-span-12",
  };

  function fieldColClass(field: SignupField) {
    if (isOrgSignup) {
      if (field.span)
        return `col-span-1 sm:col-span-2 ${spanClass[field.span]} min-w-0`;
      if (field.fullWidth)
        return "col-span-1 sm:col-span-2 lg:col-span-12 min-w-0";
      return "col-span-1 sm:col-span-1 lg:col-span-3 min-w-0";
    }
    // Login & other signups: always full-width stacked fields
    return "col-span-1 min-w-0 w-full";
  }

  const quote = portalQuotes[activePortal];
  const mailSubject = encodeURIComponent(
    `Trainer access request — ${companyName}`,
  );

  function switchMode(next: "login" | "signup") {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  function leaveCode() {
    setEnterCode(undefined);
    setForm((prev) => ({ ...prev, password: "", code: "" }));
  }

  return (
    <div className="app-theme flex h-dvh flex-col overflow-y-auto bg-surface-alt text-ink">
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between border-b border-line bg-bar px-4 backdrop-blur-xl sm:px-8">
        <BrandLockup />
        <Link
          to="/"
          className="text-sm font-medium text-accent-ink hover:underline"
        >
          Home
        </Link>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8">
        <div
          className={`w-full ${isOrgSignup ? "max-w-4xl" : "max-w-[420px]"}`}
        >
          <div className="text-center">
            <p className="text-[13px] font-medium text-ink-2">
              {activeConfig.tagline}
            </p>
            <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight">
              {isTrainerPortal || mode === "login"
                ? `Welcome Back to ${companyName}`
                : `Join ${companyName}`}
              <span className="ml-2 inline-flex align-middle">
                <InfoHint label="About this portal">
                  {isTrainerPortal
                    ? "Trainer accounts are created by QI admin from the portal."
                    : `Secure access to ${companyName} training workspace.`}
                </InfoHint>
              </span>
            </h1>
          </div>

          <div className="mt-6 rounded-2xl bg-white p-5 shadow-card sm:p-7">
            {isTrainerPortal || enterCode ? null : (
              <div
                className="segmented mb-5 grid grid-cols-2"
                role="group"
                aria-label="Sign in or sign up"
              >
                <button
                  type="button"
                  aria-pressed={mode === "login"}
                  disabled={submitting}
                  onClick={() => switchMode("login")}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "signup"}
                  disabled={submitting}
                  onClick={() => switchMode("signup")}
                >
                  Sign Up
                </button>
              </div>
            )}
            {chosenTraining ? (
              <div className="mb-5 flex items-start justify-between gap-3 rounded-xl bg-accent/10 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
                    Your Chosen Training
                    <InfoHint label="About your chosen training">
                      After you sign in, the request form opens with this
                      training already filled in.
                    </InfoHint>
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-ink">
                    {chosenTraining.title}
                  </p>
                  {chosenTraining.date ? (
                    <p className="mt-0.5 text-xs text-ink-2">
                      {formatDate(chosenTraining.date)}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={removeChosenTraining}
                  className="icon-button shrink-0"
                  title="Remove"
                  aria-label="Remove chosen training"
                >
                  <Icon name="close" />
                </button>
              </div>
            ) : null}
            <form
              onSubmit={onSubmit}
              className={`grid gap-4 ${
                isOrgSignup
                  ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-12"
                  : "grid-cols-1"
              }`}
            >
              {fields.map((field) => (
                <div
                  key={field.name}
                  className={`block text-[13px] font-medium text-ink-2 ${fieldColClass(field)}`}
                >
                  <span className="flex items-center gap-1.5">
                    <label htmlFor={`login-field-${field.name}`}>
                      {field.label}
                    </label>
                    {field.helpText ? (
                      <InfoHint label={`About ${field.label}`}>
                        {field.helpText}
                      </InfoHint>
                    ) : null}
                  </span>
                  {field.type === "select" ? (
                    <select
                      id={`login-field-${field.name}`}
                      required={field.required}
                      value={form[field.name] ?? ""}
                      onChange={(ev) =>
                        setForm((prev) => ({
                          ...prev,
                          [field.name]: ev.target.value,
                        }))
                      }
                      className={`mt-2 block w-full min-w-0 rounded-[10px] px-3.5 py-3 text-[15px] font-normal `}
                    >
                      {field.options?.map((opt) => (
                        <option key={opt.value || "empty"} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`login-field-${field.name}`}
                      type={field.type}
                      required={field.required}
                      placeholder={field.placeholder}
                      {...(field.name === "code"
                        ? {
                            inputMode: "numeric" as const,
                            autoComplete: "one-time-code",
                            autoFocus: true,
                          }
                        : {})}
                      value={
                        form[field.name] ??
                        (field.name === "inviteToken" ? inviteToken : "")
                      }
                      onChange={(ev) =>
                        setForm((prev) => ({
                          ...prev,
                          [field.name]: ev.target.value,
                        }))
                      }
                      className={`mt-2 block w-full min-w-0 rounded-[10px] px-3.5 py-3 text-[15px] font-normal `}
                    />
                  )}
                </div>
              ))}

              {error ? (
                <p className="col-span-full rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              {message ? (
                <p className="col-span-full rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
                  {message}
                </p>
              ) : null}

              {enterCode ? (
                <div className="col-span-full flex justify-end">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setError(null);
                      leaveCode();
                    }}
                    className="text-xs font-medium text-accent-ink hover:text-accent disabled:opacity-60"
                  >
                    Back to Sign In
                  </button>
                </div>
              ) : mode === "login" ? (
                <div className="col-span-full flex justify-end">
                  <button
                    type="button"
                    disabled={resettingPassword || submitting}
                    onClick={() => void onForgotPassword()}
                    className="text-xs font-medium text-accent-ink hover:text-accent disabled:opacity-60"
                  >
                    {resettingPassword
                      ? "Sending Reset Link…"
                      : "Forgot Password?"}
                  </button>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="col-span-full mt-1 rounded-full bg-accent px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {submitting
                  ? "Please Wait…"
                  : isTrainerPortal || mode === "login"
                    ? "Sign In"
                    : "Create Account"}
              </button>
              {isTrainerPortal ? (
                <a
                  href={
                    contactEmail
                      ? `mailto:${contactEmail}?subject=${mailSubject}`
                      : "/contact"
                  }
                  className="col-span-full text-center text-[13px] font-medium text-accent-ink hover:underline"
                >
                  Contact QI
                </a>
              ) : null}
            </form>
          </div>

          <blockquote className="mx-auto mt-6 max-w-md text-center text-[13px] leading-relaxed text-ink-2">
            <p>“{quote.quote}”</p>
            <footer className="mt-1 text-xs text-ink-3">{quote.author}</footer>
          </blockquote>
        </div>
      </main>
    </div>
  );
}
