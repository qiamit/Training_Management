import { HomeLink, StatusScreen } from "@/components/status-screen";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  dashboardPathForRole,
  portalForRole,
  type LoginRole,
} from "@/lib/auth/roles";

export function ProtectedRoute({ portal }: { portal: LoginRole }) {
  const { loading, session, profile, assertPortalAccess } = useAuth();
  const location = useLocation();

  if (loading) {
    return <StatusScreen message="Loading session…" />;
  }

  if (!session || !profile) {
    const loginPortal =
      portal === "quality-international" ? "quality-international" : portal;
    return (
      <Navigate
        to={`/login/${loginPortal}`}
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  // Always enforce active & approved status regardless of portal alias
  if (profile.approval_status === "pending") {
    return (
      <StatusScreen message="Your account is pending approval by a super admin.">
        <HomeLink />
      </StatusScreen>
    );
  }
  if (profile.approval_status === "rejected") {
    return (
      <StatusScreen message="Your account was rejected. Contact Quality International.">
        <HomeLink />
      </StatusScreen>
    );
  }
  if (!profile.is_active) {
    return (
      <StatusScreen message="Your account is inactive.">
        <HomeLink />
      </StatusScreen>
    );
  }

  // Org employees use learner dashboard routes
  if (portal === "organization" && profile.role === "org_employee") {
    return <Navigate to="/dashboard/individual" replace />;
  }

  if (portal === "individual" && profile.role === "org_employee") {
    // allowed — learner UI (status/active already verified above)
  } else if (portal === "quality-international" && profile.role === "trainer") {
    // Trainers use QI dashboard after Trainer Login (status/active already verified above)
  } else {
    const err = assertPortalAccess(portal);
    if (err) {
      const correct = portalForRole(profile.role);
      if (correct !== portal) {
        return <Navigate to={dashboardPathForRole(profile.role)} replace />;
      }
      return (
        <StatusScreen message={err}>
          <HomeLink />
        </StatusScreen>
      );
    }
  }

  return <Outlet />;
}
