import { useEffect, useRef, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { DashboardShell } from "@/components/dashboard-shell";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  canUseQiModeSwitch,
  isQiPathAllowedForRole,
  navForProfile,
  type QiWorkspaceMode,
  roleLabels,
} from "@/lib/auth/roles";
import {
  paymentEvents,
  proofSubmissionKey,
} from "@/features/payments/payer-group";
import { firebaseClient } from "@/lib/firebase/client";
import type { Organization, TrainingParticipantPayment } from "@/lib/firebase/types";

export function QiDashboardLayout() {
  const { profile, user, qiMode, setQiMode } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [company, setCompany] = useState<Pick<
    Organization,
    "name" | "logo_url"
  > | null>(null);
  const [proofsWaiting, setProofsWaiting] = useState(0);
  const [newEnquiries, setNewEnquiries] = useState(0);

  // Trainers read neither payments nor enquiries.
  const isOffice = canUseQiModeSwitch(profile?.role);

  // Payment proofs submitted by payers and not yet verified: shown as a
  // count on Finance Management so staff notice new proofs. One proof can
  // cover many participants, so the rows are read when their number changes.
  const proofRowsSeen = useRef(0);
  useEffect(() => {
    if (!isOffice) return;
    let cancelled = false;
    const loadCount = async () => {
      const submitted = () =>
        firebaseClient.from("training_participant_payments");
      const { count, error } = await submitted()
        .select("id", { count: "exact", head: true })
        .eq("payment_status", "submitted");
      if (cancelled || error || (count ?? 0) === proofRowsSeen.current) return;
      const { data, error: rowsError } = await submitted()
        .select("*")
        .eq("payment_status", "submitted");
      if (cancelled || rowsError) return;
      const rows = (data ?? []) as TrainingParticipantPayment[];
      proofRowsSeen.current = rows.length;
      setProofsWaiting(new Set(rows.map(proofSubmissionKey)).size);
    };
    const refresh = () => void loadCount();
    refresh();
    paymentEvents.addEventListener("updated", refresh);
    return () => {
      cancelled = true;
      paymentEvents.removeEventListener("updated", refresh);
    };
  }, [isOffice, location.pathname]);

  // Website enquiries nobody has handled yet, shown as a count on the menu.
  useEffect(() => {
    if (!isOffice) return;
    let cancelled = false;
    const loadCount = () =>
      void firebaseClient
        .from("enquiries")
        .select("id", { count: "exact", head: true })
        .eq("status", "new")
        .then(({ count, error }) => {
          if (!cancelled && !error) setNewEnquiries(count ?? 0);
        });
    loadCount();
    window.addEventListener("qi-enquiries-updated", loadCount);
    return () => {
      cancelled = true;
      window.removeEventListener("qi-enquiries-updated", loadCount);
    };
  }, [isOffice, location.pathname]);

  useEffect(() => {
    const loadCompany = () => {
      void firebaseClient
        .from("organizations")
        .select("name, logo_url")
        .eq("type", "platform")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          setCompany(
            (data as Pick<Organization, "name" | "logo_url"> | null) ?? null,
          );
        });
    };

    loadCompany();
    const onBrandUpdated = () => loadCompany();
    window.addEventListener("qi-brand-updated", onBrandUpdated);
    return () => window.removeEventListener("qi-brand-updated", onBrandUpdated);
  }, []);

  if (!profile) return null;

  if (!isQiPathAllowedForRole(profile.role, location.pathname, qiMode)) {
    return <Navigate to="/dashboard/quality-international" replace />;
  }

  const staffName =
    profile.full_name?.trim() ||
    profile.email?.split("@")[0] ||
    "QI Staff";
  const companyName = company?.name?.trim() || "Quality Engineering";
  const showModeSwitch = canUseQiModeSwitch(profile.role);

  function selectMode(mode: QiWorkspaceMode) {
    setQiMode(mode);
    if (mode === "trainer") {
      navigate("/dashboard/quality-international/assign-programmes");
    }
  }

  const badges: Record<string, number> = {
    "/dashboard/quality-international/finance": proofsWaiting,
    "/dashboard/quality-international/enquiries": newEnquiries,
  };

  const modeSwitch = showModeSwitch ? (
    <div
      className="segmented"
      aria-label="QI workspace mode"
    >
      {(["admin", "trainer"] as const).map((mode) => {
        const active = qiMode === mode;
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={active}
            onClick={() => selectMode(mode)}
            
          >
            {mode === "admin" ? "Admin" : "Trainer"}
            <span className="sr-only sm:not-sr-only"> Mode</span>
          </button>
        );
      })}
    </div>
  ) : null;

  return (
    <DashboardShell
      portalLabel={companyName}
      userEmail={profile.email ?? user?.email ?? ""}
      userName={staffName}
      userRoleLabel={
        qiMode === "trainer" ? "Trainer Mode" : roleLabels[profile.role]
      }
      brand={{
        name: companyName,
        logoUrl: company?.logo_url ?? null,
        subtitle:
          qiMode === "trainer" ? "Trainer Mode" : roleLabels[profile.role],
        markMode: "org",
      }}
      workspaceTitle={companyName}
      workspaceControls={modeSwitch}
      navItems={navForProfile(profile.role, qiMode).map((item) =>
        badges[item.href] ? { ...item, badge: badges[item.href] } : item,
      )}
    >
      <Outlet />
    </DashboardShell>
  );
}

export function OrgDashboardLayout() {
  const { profile, user } = useAuth();
  const [org, setOrg] = useState<Pick<Organization, "name" | "logo_url"> | null>(
    null,
  );

  useEffect(() => {
    if (!profile?.org_id) return;

    const loadOrg = () => {
      void firebaseClient
        .from("organizations")
        .select("name, logo_url")
        .eq("id", profile.org_id!)
        .maybeSingle()
        .then(({ data }) => {
          setOrg(
            (data as Pick<Organization, "name" | "logo_url"> | null) ?? null,
          );
        });
    };

    loadOrg();
    const onBrandUpdated = () => loadOrg();
    window.addEventListener("org-brand-updated", onBrandUpdated);
    return () => window.removeEventListener("org-brand-updated", onBrandUpdated);
  }, [profile?.org_id]);

  if (!profile) return null;

  const orgName = org?.name ?? "Organization";

  return (
    <DashboardShell
      portalLabel="Organization"
      userEmail={profile.email ?? user?.email ?? ""}
      userName={profile.full_name}
      userRoleLabel={roleLabels[profile.role]}
      brand={{
        name: orgName,
        logoUrl: org?.logo_url,
        subtitle: "Organization",
      }}
      workspaceTitle={orgName}
      navItems={navForProfile(profile.role)}
    >
      <Outlet />
    </DashboardShell>
  );
}

export function IndividualDashboardLayout() {
  const { profile, user } = useAuth();
  const [org, setOrg] = useState<Pick<Organization, "name" | "logo_url"> | null>(
    null,
  );

  useEffect(() => {
    if (!profile?.org_id) {
      setOrg(null);
      return;
    }

    const loadOrg = () => {
      void firebaseClient
        .from("organizations")
        .select("name, logo_url")
        .eq("id", profile.org_id!)
        .maybeSingle()
        .then(({ data }) => {
          setOrg(
            (data as Pick<Organization, "name" | "logo_url"> | null) ?? null,
          );
        });
    };

    loadOrg();
    const onBrandUpdated = () => loadOrg();
    window.addEventListener("org-brand-updated", onBrandUpdated);
    return () => window.removeEventListener("org-brand-updated", onBrandUpdated);
  }, [profile?.org_id]);

  if (!profile) return null;

  const isOrgLearner = profile.role === "org_employee";
  const learnerName = profile.full_name?.trim() || "Learner";
  const orgName = org?.name ?? (isOrgLearner ? "Organization" : null);
  const portalLabel = isOrgLearner ? "Organization" : "Individual";

  return (
    <DashboardShell
      portalLabel={portalLabel}
      userEmail={profile.email ?? user?.email ?? ""}
      userName={profile.full_name}
      userRoleLabel={roleLabels[profile.role]}
      brand={
        isOrgLearner && orgName
          ? {
              name: orgName,
              logoUrl: org?.logo_url,
              subtitle: portalLabel,
              markMode: "org",
            }
          : {
              name: learnerName,
              logoUrl: null,
              subtitle: portalLabel,
              markMode: "person",
            }
      }
      workspaceTitle={learnerName}
      navItems={navForProfile(profile.role)}
    >
      <Outlet />
    </DashboardShell>
  );
}
