import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { firebaseAuth, firebaseClient } from "@/lib/firebase/client";
import { bootstrapSuperAdminEmails } from "@/lib/firebase/config";
import { provisionUserProfile } from "@/lib/firebase/auth-provisioning";
import type { AppRole, Profile } from "@/lib/firebase/types";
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

type AuthContextValue = {
  session: AuthSession | null;
  user: User | null;
  profile: Profile | null;
  qiMode: QiWorkspaceMode;
  setQiMode: (mode: QiWorkspaceMode) => void;
  isTrainerView: boolean;
  loading: boolean;
  refreshProfile: () => Promise<Profile | null>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (
    portal: LoginRole,
    form: Record<string, string>,
  ) => Promise<{ error?: string; message?: string }>;
  signOut: () => Promise<void>;
  assertPortalAccess: (portal: LoginRole) => string | null;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await firebaseClient
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error(error);
    return null;
  }
  return (data as Profile | null) ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferredQiMode, setPreferredQiMode] =
    useState<QiWorkspaceMode>("admin");
  const [loading, setLoading] = useState(true);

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

  const refreshProfile = useCallback(async () => {
    const current = firebaseAuth.currentUser;
    if (!current) {
      setProfile(null);
      return null;
    }
    let next = await fetchProfile(current.uid);
    if (
      !next &&
      current.email &&
      bootstrapSuperAdminEmails.includes(current.email.trim().toLowerCase())
    ) {
      try {
        next = await provisionUserProfile(current.uid, current.email, {
          portal: "quality-international",
          full_name: current.displayName || "Super Admin",
        });
      } catch (err) {
        console.error(err);
      }
    }
    setProfile(next);
    return next;
  }, []);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = onAuthStateChanged(firebaseAuth, (nextUser) => {
      if (!mounted) return;
      setUser(nextUser);
      if (nextUser) {
        void fetchProfile(nextUser.uid).then(async (p) => {
          let resolved = p;
          if (
            !resolved &&
            nextUser.email &&
            bootstrapSuperAdminEmails.includes(
              nextUser.email.trim().toLowerCase(),
            )
          ) {
            try {
              resolved = await provisionUserProfile(
                nextUser.uid,
                nextUser.email,
                {
                  portal: "quality-international",
                  full_name: nextUser.displayName || "Super Admin",
                },
              );
            } catch (err) {
              console.error(err);
            }
          }
          if (mounted) {
            setProfile(resolved);
            setLoading(false);
          }
        });
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await refreshProfile();
        return {};
      } catch (err) {
        return {
          error:
            err instanceof Error ? err.message : "Failed to sign in.",
        };
      }
    },
    [refreshProfile],
  );

  const signUp = useCallback(
    async (portal: LoginRole, form: Record<string, string>) => {
      const email = form.email?.trim();
      const password = form.password;
      if (!email || !password) {
        return { error: "Email and password are required." };
      }
      if (form.confirmPassword && form.confirmPassword !== password) {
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

        const createdProfile = await provisionUserProfile(
          cred.user.uid,
          email,
          {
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
          },
        );

        setProfile(createdProfile);

        if (createdProfile.approval_status === "pending") {
          await firebaseSignOut(firebaseAuth);
          setProfile(null);
          return {
            message:
              "Account created. Your account is pending approval by a super admin.",
          };
        }

        return { message: "Account created. You are signed in." };
      } catch (err) {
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
      refreshProfile,
      signIn,
      signUp,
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
      refreshProfile,
      signIn,
      signUp,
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
