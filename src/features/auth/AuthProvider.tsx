import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
  type UserCredential,
} from "firebase/auth";
import { firebaseAuth, firebaseClient } from "@/lib/firebase/client";
import { bootstrapSuperAdminEmails } from "@/lib/firebase/config";
import {
  clearPendingSignup,
  loadPendingSignup,
  provisionUserProfile,
  savePendingSignup,
} from "@/lib/firebase/auth-provisioning";
import type { AppRole, Profile } from "@/lib/firebase/types";
import { secondStep } from "@/lib/auth/two-step";
import {
  effectiveQiMode,
  dashboardPathForRole,
  type QiWorkspaceMode,
  type LoginRole,
  roleConfigMap,
} from "@/lib/auth/roles";

export type AuthSession = {
  user: User;
};

export type SignInResult = {
  error?: string;
  profile?: Profile | null;
  /** The password was right and 2-step login is on: call this with the code. */
  enterCode?: (code: string) => Promise<SignInResult>;
};

type AuthContextValue = {
  session: AuthSession | null;
  user: User | null;
  profile: Profile | null;
  qiMode: QiWorkspaceMode;
  setQiMode: (mode: QiWorkspaceMode) => void;
  isTrainerView: boolean;
  loading: boolean;
  /** Signed in, but the account's details could not be read. */
  profileFailed: boolean;
  retryProfile: () => void;
  refreshProfile: () => Promise<Profile | null>;
  signIn: (
    email: string,
    password: string,
    continuePath?: string,
  ) => Promise<SignInResult>;
  signUp: (
    portal: LoginRole,
    form: Record<string, string>,
    continuePath?: string,
  ) => Promise<{ error?: string; message?: string }>;
  resetPassword: (email: string) => Promise<{ error?: string; message?: string }>;
  signOut: () => Promise<void>;
  assertPortalAccess: (portal: LoginRole) => string | null;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Sends the verification link. `continuePath` is where its "Continue" button
 * leads, so the person comes back to the right sign-in page even when they
 * open the email on another device.
 */
async function sendVerificationLink(
  user: User,
  continuePath?: string,
): Promise<void> {
  if (continuePath) {
    try {
      await sendEmailVerification(user, {
        url: `${window.location.origin}${continuePath}`,
      });
      return;
    } catch (err) {
      // This web address is not on Firebase's authorized list: the plain link
      // still verifies the email, it just has no way back.
      const code = (err as { code?: string }).code ?? "";
      if (!code.includes("continue-uri")) throw err;
    }
  }
  await sendEmailVerification(user);
}

/** Waits before reading the profile again after a failure. */
const PROFILE_RETRY_MS = [800, 2500];

/** Null when the account has no profile. Throws when that cannot be known. */
async function fetchProfile(userId: string): Promise<Profile | null> {
  for (let attempt = 0; ; attempt += 1) {
    const { data, error } = await firebaseClient
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (!error) return (data as Profile | null) ?? null;
    if (attempt >= PROFILE_RETRY_MS.length) {
      throw new Error(
        "Your account could not be loaded. Check your internet connection and try again.",
      );
    }
    await new Promise((done) => setTimeout(done, PROFILE_RETRY_MS[attempt]));
  }
}

/** The person's profile; the first super admins get theirs here. */
async function loadProfile(user: User): Promise<Profile | null> {
  const found = await fetchProfile(user.uid);
  if (
    found ||
    !user.email ||
    !bootstrapSuperAdminEmails.includes(user.email.trim().toLowerCase())
  ) {
    return found;
  }
  try {
    return await provisionUserProfile(user.uid, user.email, {
      portal: "quality-international",
      full_name: user.displayName || "Super Admin",
    });
  } catch (err) {
    console.error(err);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferredQiMode, setPreferredQiMode] =
    useState<QiWorkspaceMode>("admin");
  const [loading, setLoading] = useState(true);
  const [profileFailed, setProfileFailed] = useState(false);
  const provisioningUidRef = useRef<string | null>(null);

  const session = useMemo<AuthSession | null>(
    () => (user ? { user } : null),
    [user],
  );

  const qiMode = effectiveQiMode(profile?.role, preferredQiMode);
  const isTrainerView = qiMode === "trainer";

  useEffect(() => {
    if (!profile?.id) {
      setPreferredQiMode("admin");
      return;
    }
    try {
      const stored = localStorage.getItem(`tm-qi-mode:${profile.id}`);
      setPreferredQiMode(stored === "trainer" ? "trainer" : "admin");
    } catch {
      setPreferredQiMode("admin");
    }
  }, [profile?.id]);

  const setQiMode = useCallback(
    (mode: QiWorkspaceMode) => {
      const next = effectiveQiMode(profile?.role, mode);
      setPreferredQiMode(next);
      if (profile?.id) {
        try {
          localStorage.setItem(`tm-qi-mode:${profile.id}`, next);
        } catch {
          /* local storage may be unavailable */
        }
      }
    },
    [profile?.id, profile?.role],
  );

  const reloadProfile = useCallback(async () => {
    const current = firebaseAuth.currentUser;
    const next = current ? await loadProfile(current) : null;
    setProfile(next);
    setProfileFailed(false);
    return next;
  }, []);

  /** Keeps the profile on screen when the new one cannot be read. */
  const refreshProfile = useCallback(
    () =>
      reloadProfile().catch((err: unknown) => {
        console.error(err);
        return null;
      }),
    [reloadProfile],
  );

  const retryProfile = useCallback(() => {
    setLoading(true);
    reloadProfile()
      .catch(() => setProfileFailed(true))
      .finally(() => setLoading(false));
  }, [reloadProfile]);

  useEffect(() => {
    if (!profileFailed) return;
    window.addEventListener("online", retryProfile);
    return () => window.removeEventListener("online", retryProfile);
  }, [profileFailed, retryProfile]);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = onAuthStateChanged(firebaseAuth, (nextUser) => {
      if (!mounted) return;
      setUser(nextUser);
      setProfileFailed(false);
      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }
      // While true, signUp() or signIn() is creating this user's profile.
      const isProvisioning = () => provisioningUidRef.current === nextUser.uid;
      const isStale = () =>
        !mounted ||
        isProvisioning() ||
        firebaseAuth.currentUser?.uid !== nextUser.uid;
      if (isProvisioning()) return;
      loadProfile(nextUser).then(
        (loaded) => {
          if (isStale()) return;
          setProfile(loaded);
          setLoading(false);
        },
        () => {
          if (isStale()) return;
          setProfileFailed(true);
          setLoading(false);
        },
      );
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, continuePath?: string) => {
      const finish = async (cred: UserCredential): Promise<SignInResult> => {
        let loadedProfile = await reloadProfile();

        // First sign-in after signup: the profile is created only once the
        // email is verified.
        if (!loadedProfile) {
          const pending = await loadPendingSignup(cred.user.uid);
          if (pending) {
            await cred.user.reload();
            if (!cred.user.emailVerified) {
              await sendVerificationLink(cred.user, continuePath).catch(() => {});
              await firebaseSignOut(firebaseAuth);
              return {
                error:
                  "Please verify your email first. We have sent the verification link again — open it, then sign in.",
              };
            }
            // The security rules read email_verified from the ID token.
            await cred.user.getIdToken(true);
            provisioningUidRef.current = cred.user.uid;
            try {
              loadedProfile = await provisionUserProfile(
                cred.user.uid,
                cred.user.email ?? email.trim(),
                pending,
              );
            } finally {
              provisioningUidRef.current = null;
            }
            await clearPendingSignup(cred.user.uid);
            setProfile(loadedProfile);
          }
        }
        return { profile: loadedProfile };
      };
      const attempt = async (
        step: () => Promise<UserCredential>,
      ): Promise<SignInResult> => {
        try {
          return await finish(await step());
        } catch (err) {
          const next = secondStep(err);
          if (next) return { enterCode: (code) => attempt(() => next(code)) };
          return {
            error:
              err instanceof Error ? err.message : "Failed to sign in.",
          };
        }
      };
      return attempt(() =>
        signInWithEmailAndPassword(firebaseAuth, email.trim(), password),
      );
    },
    [reloadProfile],
  );

  const resetPassword = useCallback(async (email: string) => {
    const trimmed = email.trim();
    if (!trimmed) {
      return { error: "Please enter your email address first." };
    }
    try {
      await sendPasswordResetEmail(firebaseAuth, trimmed);
      return {
        message: "Password reset link sent. Please check your inbox.",
      };
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : "Could not send password reset email.",
      };
    }
  }, []);

  const signUp = useCallback(
    async (
      portal: LoginRole,
      form: Record<string, string>,
      continuePath?: string,
    ) => {
      const email = form.email?.trim();
      const password = form.password;
      if (!email || !password) {
        return { error: "Email and password are required." };
      }
      if (
        form.confirmPassword !== undefined &&
        form.confirmPassword !== password
      ) {
        return { error: "Password and Retype Password do not match." };
      }
      if (password.length < 8) {
        return { error: "Password must be at least 8 characters." };
      }

      try {
        const cred = await createUserWithEmailAndPassword(
          firebaseAuth,
          email,
          password,
        );
        // No profile yet: park the details, send the verification link and
        // sign out. The account is provisioned on the first verified sign-in.
        provisioningUidRef.current = cred.user.uid;
        try {
          await savePendingSignup(cred.user.uid, {
            portal,
            full_name: form.fullName ?? "",
            designation: form.designation ?? "",
            mobile: form.mobile ?? "",
            city: form.city ?? "",
            country: form.country ?? "",
            organization_name: form.organizationName ?? "",
            industry: form.industry ?? "",
            employee_count: form.employeeCount ?? "",
            occupation: form.occupation ?? "",
            qualification: form.qualification ?? "",
            date_of_birth: form.dateOfBirth ?? "",
            invite_token: form.inviteToken ?? "",
            gst_number: form.gstNumber ?? "",
            address: form.address ?? "",
            pin_code: form.pinCode ?? "",
            state: form.state ?? "",
          }).catch(async (saveErr) => {
            // Without the parked details the account could never be finished
            // (sign-up says "email in use", sign-in finds nothing), so remove
            // the half-created login and let the person simply try again.
            await cred.user.delete().catch(() => {});
            throw saveErr;
          });
          await sendVerificationLink(cred.user, continuePath);
        } finally {
          provisioningUidRef.current = null;
          await firebaseSignOut(firebaseAuth);
          setProfile(null);
          setLoading(false);
        }

        return {
          message: `Account created. We sent a verification link to ${email}. Open it, then sign in here to finish setting up your account.`,
        };
      } catch (err) {
        provisioningUidRef.current = null;
        return {
          error:
            err instanceof Error ? err.message : "Could not create account.",
        };
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(firebaseAuth);
    setProfile(null);
    setUser(null);
  }, []);

  const assertPortalAccess = useCallback(
    (portal: LoginRole) => {
      if (!profile) return "Please sign in.";
      if (profile.approval_status === "pending") {
        return "Your account is pending approval by a super admin.";
      }
      if (profile.approval_status === "rejected") {
        return "Your account was rejected. Contact Quality International.";
      }
      if (!profile.is_active) {
        return "Your account is inactive.";
      }
      const allowed = roleConfigMap[portal].allowedAppRoles;
      if (!allowed.includes(profile.role as AppRole)) {
        return "You are not authorized for this login portal.";
      }
      return null;
    },
    [profile],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      qiMode,
      setQiMode,
      isTrainerView,
      loading,
      profileFailed,
      retryProfile,
      refreshProfile,
      signIn,
      signUp,
      resetPassword,
      signOut,
      assertPortalAccess,
    }),
    [
      session,
      user,
      profile,
      qiMode,
      setQiMode,
      isTrainerView,
      loading,
      profileFailed,
      retryProfile,
      refreshProfile,
      signIn,
      signUp,
      resetPassword,
      signOut,
      assertPortalAccess,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function useRequireAuth(portal?: LoginRole) {
  const auth = useAuth();
  const gateError =
    portal && auth.profile && !auth.loading
      ? auth.assertPortalAccess(portal)
      : null;
  return {
    ...auth,
    gateError,
    homePath: auth.profile ? dashboardPathForRole(auth.profile.role) : "/",
  };
}
