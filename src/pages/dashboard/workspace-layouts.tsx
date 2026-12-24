import { useEffect, useMemo, useState } from "react";
import { Link, Outlet, useParams } from "react-router-dom";
import { DashboardShell, type DashboardNavItem } from "@/components/dashboard-shell";
import { InfoHint } from "@/components/info-hint";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  WorkspacePreviewProvider,
  type WorkspacePreviewState,
} from "@/features/workspace/WorkspacePreview";
import { roleLabels } from "@/lib/auth/roles";
import { firebaseClient } from "@/lib/firebase/client";
import type { Organization, Profile } from "@/lib/firebase/types";

function orgWorkspaceNav(orgId: string): DashboardNavItem[] {
  const base = `/dashboard/quality-international/org-workspace/${orgId}`;
  return [
    { label: "Dashboard", href: base, icon: "overview" },
    { label: "Training Plan", href: `${base}/training-plan`, icon: "plan" },
    { label: "Programme Request", href: `${base}/programme-request`, icon: "request" },
    {
      label: "Assigned Trainings",
      href: `${base}/assigned-trainings`,
      icon: "play",
    },
    {
      label: "Training Payment",
      href: `${base}/training-payment`,
      icon: "card",
    },
    {
      label: "Organization Employees",
      href: `${base}/employees`,
      icon: "people",
      userMenu: true,
    },
    {
      label: "Organization Details",
      href: `${base}/details`,
      icon: "building",
      userMenu: true,
    },
  ];
}

function individualWorkspaceNav(userId: string): DashboardNavItem[] {
  const base = `/dashboard/quality-international/individual-workspace/${userId}`;
  return [
    { label: "Dashboard", href: base, icon: "overview" },
    { label: "Training Plan", href: `${base}/training-plan`, icon: "plan" },
    { label: "Programme Request", href: `${base}/programme-request`, icon: "request" },
    {
      label: "Assigned Trainings",
      href: `${base}/assigned-trainings`,
      icon: "play",
    },
    { label: "Study Material", href: `${base}/study-material`, icon: "book" },
    {
      label: "Completed Trainings",
      href: `${base}/completed-trainings`,
      icon: "completed",
    },
    { label: "My Profile", href: `${base}/profile`, icon: "person" },
  ];
}

function PreviewBanner({
  label,
  backTo,
  backLabel,
}: {
  label: string;
  backTo: string;
  backLabel: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent/10 px-4 py-3">
      <div>
        <div className="flex items-center gap-2">
          <p className="text-xs font-semibold text-indigo-600">
            QI Preview — View Only
          </p>
          <InfoHint label="About QI preview">
            Super Administrator, QI Staff &amp; Trainer can view this dashboard
            but cannot edit or delete.
          </InfoHint>
        </div>
        <p className="text-sm font-semibold text-indigo-950">{label}</p>
      </div>
      <Link
        to={backTo}
        className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
      >
        {backLabel}
      </Link>
    </div>
  );
}

export function QiOrgWorkspaceLayout() {
  const { orgId } = useParams<{ orgId: string }>();
  const { profile, user } = useAuth();
  const [org, setOrg] = useState<Organization | null>(null);
  const [loadingOrg, setLoadingOrg] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) {
      setOrg(null);
      setLoadingOrg(false);
      return;
    }
    let cancelled = false;
    setLoadingOrg(true);
    setError(null);
    setOrg(null);
    void (async () => {
      const { data, error: loadError } = await firebaseClient
        .from("organizations")
        .select("*")
        .eq("id", orgId)
        .maybeSingle();
      if (cancelled) return;
      if (loadError) {
        setError(loadError.message);
        setOrg(null);
        setLoadingOrg(false);
        return;
      }
      setOrg((data as Organization | null) ?? null);
      setLoadingOrg(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const preview = useMemo<WorkspacePreviewState | null>(() => {
    if (!orgId || !org) return null;
    return {
      kind: "organization",
      orgId,
      label: org.name,
      backTo: "/dashboard/quality-international/organizations",
    };
  }, [org, orgId]);

  if (!profile) return null;
  if (!orgId) {
    return <p className="p-6 text-sm text-red-600">Organization not found.</p>;
  }
  if (loadingOrg) {
    return <p className="p-6 text-sm text-slate-500">Loading organization…</p>;
  }
  if (error) {
    return <p className="p-6 text-sm text-red-600">{error}</p>;
  }
  if (!org || !preview) {
    return <p className="p-6 text-sm text-red-600">Organization not found.</p>;
  }

  return (
    <WorkspacePreviewProvider value={preview}>
      <DashboardShell
        portalLabel="Organization"
        userEmail={profile.email ?? user?.email ?? ""}
        userName={profile.full_name}
        userRoleLabel={roleLabels[profile.role]}
        brand={{
          name: org.name,
          logoUrl: org.logo_url,
          subtitle: "Organization",
          markMode: "org",
        }}
        workspaceTitle={org.name}
        navItems={orgWorkspaceNav(orgId)}
      >
        <PreviewBanner
          label={org.name}
          backTo={preview.backTo}
          backLabel="Back to Organizations"
        />
        <Outlet />
      </DashboardShell>
    </WorkspacePreviewProvider>
  );
}

export function QiIndividualWorkspaceLayout() {
  const { userId } = useParams<{ userId: string }>();
  const { profile, user } = useAuth();
  const [learner, setLearner] = useState<Profile | null>(null);
  const [loadingLearner, setLoadingLearner] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setLearner(null);
      setLoadingLearner(false);
      return;
    }
    let cancelled = false;
    setLoadingLearner(true);
    setError(null);
    setLearner(null);
    void (async () => {
      const { data, error: loadError } = await firebaseClient
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;
      if (loadError) {
        setError(loadError.message);
        setLearner(null);
        setLoadingLearner(false);
        return;
      }
      setLearner((data as Profile | null) ?? null);
      setLoadingLearner(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const preview = useMemo<WorkspacePreviewState | null>(() => {
    if (!userId || !learner) return null;
    return {
      kind: "individual",
      userId,
      orgId: learner.org_id,
      label: learner.full_name?.trim() || learner.email || "Learner",
      backTo: "/dashboard/quality-international/individuals",
      user: learner,
    };
  }, [learner, userId]);

  if (!profile) return null;
  if (!userId) {
    return <p className="p-6 text-sm text-red-600">Learner not found.</p>;
  }
  if (loadingLearner) {
    return <p className="p-6 text-sm text-slate-500">Loading learner…</p>;
  }
  if (error) {
    return <p className="p-6 text-sm text-red-600">{error}</p>;
  }
  if (!learner || !preview) {
    return <p className="p-6 text-sm text-red-600">Learner not found.</p>;
  }

  const learnerName = preview.label;

  return (
    <WorkspacePreviewProvider value={preview}>
      <DashboardShell
        portalLabel="Individual"
        userEmail={profile.email ?? user?.email ?? ""}
        userName={profile.full_name}
        userRoleLabel={roleLabels[profile.role]}
        brand={{
          name: learnerName,
          logoUrl: null,
          subtitle: "Individual Preview",
          markMode: "person",
        }}
        workspaceTitle={learnerName}
        navItems={individualWorkspaceNav(userId)}
      >
        <PreviewBanner
          label={learnerName}
          backTo={preview.backTo}
          backLabel="Back to Individuals"
        />
        <Outlet />
      </DashboardShell>
    </WorkspacePreviewProvider>
  );
}
