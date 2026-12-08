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
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-600">
        Loading session…
      </div>
    );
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
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
        <p className="text-sm font-medium text-slate-800">
          Your account is pending approval by a super admin.
        </p>
        <a href="/" className="text-sm text-indigo-600 underline">
          Back to home
        </a>
      </div>
    );
  }
  if (profile.approval_status === "rejected") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
        <p className="text-sm font-medium text-slate-800">
          Your account was rejected. Contact Quality International.
        </p>
        <a href="/" className="text-sm text-indigo-600 underline">
          Back to home
        </a>
      </div>
    );
  }
  if (!profile.is_active) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
        <p className="text-sm font-medium text-slate-800">
          Your account is inactive.
        </p>
        <a href="/" className="text-sm text-indigo-600 underline">
          Back to home
        </a>
      </div>
    );
  }

  // Org employees use learner dashboard routes
  if (portal === "organization" && profile.role === "org_employee") {
    return <Navigate to="/dashboard/individual" replace />;
  }

  if (portal === "individual" && profile.role === "org_employee") {
    // allowed — learner UI (status/active already verified above)
  } else if (
    portal === "quality-international" &&
    profile.role === "trainer"
  ) {
    // Trainers use QI dashboard after Trainer Login (status/active already verified above)
  } else {
    const err = assertPortalAccess(portal);
    if (err) {
      const correct = portalForRole(profile.role);
      if (correct !== portal) {
        return <Navigate to={dashboardPathForRole(profile.role)} replace />;
      }
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
          <p className="text-sm font-medium text-slate-800">{err}</p>
          <a href="/" className="text-sm text-indigo-600 underline">
            Back to home
          </a>
        </div>
      );
    }
  }

  return <Outlet />;
}
