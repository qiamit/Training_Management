import { StatusScreen } from "@/components/status-screen";
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { PublicLayout } from "@/pages/public/PublicLayout";
import { HomePage } from "@/pages/public/HomePage";
import { LoginPage } from "@/pages/login/LoginPage";
import { AuthCallbackPage } from "@/pages/AuthCallbackPage";

const AboutPage = lazy(() =>
  import("@/pages/public/AboutPage").then((m) => ({ default: m.AboutPage })),
);
const ServicesPage = lazy(() =>
  import("@/pages/public/ServicesPage").then((m) => ({
    default: m.ServicesPage,
  })),
);
const StandardsPage = lazy(() =>
  import("@/pages/public/StandardsPage").then((m) => ({
    default: m.StandardsPage,
  })),
);
const TrainingsPage = lazy(() =>
  import("@/pages/public/TrainingsPage").then((m) => ({
    default: m.TrainingsPage,
  })),
);
const PortalsPage = lazy(() =>
  import("@/pages/public/PortalsPage").then((m) => ({
    default: m.PortalsPage,
  })),
);
const ContactPage = lazy(() =>
  import("@/pages/public/ContactPage").then((m) => ({
    default: m.ContactPage,
  })),
);
const VerifyCertificatePage = lazy(() =>
  import("@/pages/public/VerifyCertificatePage").then((m) => ({
    default: m.VerifyCertificatePage,
  })),
);

const QiDashboardLayout = lazy(() =>
  import("@/pages/dashboard/layouts").then((m) => ({
    default: m.QiDashboardLayout,
  })),
);
const OrgDashboardLayout = lazy(() =>
  import("@/pages/dashboard/layouts").then((m) => ({
    default: m.OrgDashboardLayout,
  })),
);
const IndividualDashboardLayout = lazy(() =>
  import("@/pages/dashboard/layouts").then((m) => ({
    default: m.IndividualDashboardLayout,
  })),
);
const QiOrgWorkspaceLayout = lazy(() =>
  import("@/pages/dashboard/workspace-layouts").then((m) => ({
    default: m.QiOrgWorkspaceLayout,
  })),
);
const QiIndividualWorkspaceLayout = lazy(() =>
  import("@/pages/dashboard/workspace-layouts").then((m) => ({
    default: m.QiIndividualWorkspaceLayout,
  })),
);

// Quality International core pages
const QiOverviewPage = lazy(() =>
  import("@/pages/dashboard/quality-international/core-pages").then((m) => ({
    default: m.QiOverviewPage,
  })),
);
const QiOrganizationsPage = lazy(() =>
  import("@/pages/dashboard/quality-international/core-pages").then((m) => ({
    default: m.QiOrganizationsPage,
  })),
);
const QiAssignProgrammesPage = lazy(() =>
  import("@/pages/dashboard/quality-international/core-pages").then((m) => ({
    default: m.QiAssignProgrammesPage,
  })),
);
const QiIndividualsPage = lazy(() =>
  import("@/pages/dashboard/quality-international/core-pages").then((m) => ({
    default: m.QiIndividualsPage,
  })),
);
const QiCompanySettingsPage = lazy(() =>
  import("@/pages/dashboard/quality-international/core-pages").then((m) => ({
    default: m.QiCompanySettingsPage,
  })),
);

// Quality International ops pages
const QiProgrammesPage = lazy(() =>
  import("@/pages/dashboard/quality-international/ops-pages").then((m) => ({
    default: m.QiProgrammesPage,
  })),
);
const QiTrainingRequestsPage = lazy(() =>
  import("@/pages/dashboard/quality-international/ops-pages").then((m) => ({
    default: m.QiTrainingRequestsPage,
  })),
);
const QiFinancePage = lazy(() =>
  import("@/pages/dashboard/quality-international/ops-pages").then((m) => ({
    default: m.QiFinancePage,
  })),
);
const QiTrainersPage = lazy(() =>
  import("@/pages/dashboard/quality-international/ops-pages").then((m) => ({
    default: m.QiTrainersPage,
  })),
);
const QiEmployeesPage = lazy(() =>
  import("@/pages/dashboard/quality-international/ops-pages").then((m) => ({
    default: m.QiEmployeesPage,
  })),
);

const QiEnquiriesPage = lazy(() =>
  import("@/pages/dashboard/quality-international/enquiries-page").then(
    (m) => ({ default: m.QiEnquiriesPage }),
  ),
);

// Evaluation pages
const QiEvaluationPage = lazy(() =>
  import("@/pages/dashboard/evaluation-pages").then((m) => ({
    default: m.QiEvaluationPage,
  })),
);
const QiAttendancePage = lazy(() =>
  import("@/pages/dashboard/attendance-page").then((m) => ({
    default: m.QiAttendancePage,
  })),
);
const TraineeEvaluationsPage = lazy(() =>
  import("@/pages/dashboard/evaluation-pages").then((m) => ({
    default: m.TraineeEvaluationsPage,
  })),
);
const StudyMaterialPage = lazy(() =>
  import("@/pages/dashboard/study-material-page").then((m) => ({
    default: m.StudyMaterialPage,
  })),
);

// Organization pages
const OrgOverviewPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgOverviewPage,
  })),
);
const OrgEmployeesPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgEmployeesPage,
  })),
);
const OrgDetailsPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgDetailsPage,
  })),
);
const OrgTrainingPlanPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgTrainingPlanPage,
  })),
);
const OrgProgrammeRequestPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgProgrammeRequestPage,
  })),
);
const OrgAssignedTrainingsPage = lazy(() =>
  import("@/pages/dashboard/organization/pages").then((m) => ({
    default: m.OrgAssignedTrainingsPage,
  })),
);
const OrgTrainingPaymentPage = lazy(() =>
  import("@/pages/dashboard/organization/training-payment-page").then((m) => ({
    default: m.OrgTrainingPaymentPage,
  })),
);
const IndividualPaymentPage = lazy(() =>
  import("@/features/payments/IndividualPaymentPage").then((m) => ({
    default: m.IndividualPaymentPage,
  })),
);

// Individual / learner pages
const IndividualOverviewPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualOverviewPage,
  })),
);
const IndividualTrainingPlanPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualTrainingPlanPage,
  })),
);
const IndividualProgrammeRequestPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualProgrammeRequestPage,
  })),
);
const IndividualAssignedTrainingsPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualAssignedTrainingsPage,
  })),
);
const IndividualCompletedTrainingsPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualCompletedTrainingsPage,
  })),
);
const IndividualCertificatesPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualCertificatesPage,
  })),
);
const IndividualSessionsPage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualSessionsPage,
  })),
);
const IndividualProfilePage = lazy(() =>
  import("@/pages/dashboard/individual/pages").then((m) => ({
    default: m.IndividualProfilePage,
  })),
);

function RouteLoadingFallback() {
  return (
    <StatusScreen message="Loading…" />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/standards" element={<StandardsPage />} />
        <Route path="/trainings" element={<TrainingsPage />} />
        <Route path="/portals" element={<PortalsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/verify/:code?" element={<VerifyCertificatePage />} />
      </Route>
      <Route path="/login/:role" element={<LoginPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      <Route element={<ProtectedRoute portal="quality-international" />}>
        <Route
          path="/dashboard/quality-international"
          element={<QiDashboardLayout />}
        >
          <Route index element={<QiOverviewPage />} />
          <Route
            path="assign-programmes"
            element={<QiAssignProgrammesPage />}
          />
          <Route path="attendance" element={<QiAttendancePage />} />
          <Route path="evaluation" element={<QiEvaluationPage />} />
          <Route path="organizations" element={<QiOrganizationsPage />} />
          <Route path="individuals" element={<QiIndividualsPage />} />
          <Route path="training-programmes" element={<QiProgrammesPage />} />
          <Route
            path="sessions"
            element={
              <Navigate
                to="/dashboard/quality-international/assign-programmes"
                replace
              />
            }
          />
          <Route
            path="training-requests"
            element={<QiTrainingRequestsPage />}
          />
          <Route path="enquiries" element={<QiEnquiriesPage />} />
          <Route path="finance" element={<QiFinancePage />} />
          <Route path="trainers" element={<QiTrainersPage />} />
          <Route path="qi-employees" element={<QiEmployeesPage />} />
          <Route
            path="user-approvals"
            element={
              <Navigate
                to="/dashboard/quality-international/trainers"
                replace
              />
            }
          />
          <Route path="company-setting" element={<QiCompanySettingsPage />} />
        </Route>

        <Route
          path="/dashboard/quality-international/org-workspace/:orgId"
          element={<QiOrgWorkspaceLayout />}
        >
          <Route index element={<OrgOverviewPage />} />
          <Route path="employees" element={<OrgEmployeesPage />} />
          <Route path="details" element={<OrgDetailsPage />} />
          <Route path="training-plan" element={<OrgTrainingPlanPage />} />
          <Route
            path="programme-request"
            element={<OrgProgrammeRequestPage />}
          />
          <Route
            path="assigned-trainings"
            element={<OrgAssignedTrainingsPage />}
          />
          <Route
            path="training-payment"
            element={<OrgTrainingPaymentPage />}
          />
          <Route path="evaluations" element={<TraineeEvaluationsPage />} />
        </Route>

        <Route
          path="/dashboard/quality-international/individual-workspace/:userId"
          element={<QiIndividualWorkspaceLayout />}
        >
          <Route index element={<IndividualOverviewPage />} />
          <Route
            path="training-plan"
            element={<IndividualTrainingPlanPage />}
          />
          <Route
            path="programme-request"
            element={<IndividualProgrammeRequestPage />}
          />
          <Route
            path="assigned-trainings"
            element={<IndividualAssignedTrainingsPage />}
          />
          <Route path="study-material" element={<StudyMaterialPage />} />
          <Route path="training-payment" element={<IndividualPaymentPage />} />
          <Route path="evaluations" element={<TraineeEvaluationsPage />} />
          <Route
            path="completed-trainings"
            element={<IndividualCompletedTrainingsPage />}
          />
          <Route
            path="certificates"
            element={<IndividualCertificatesPage />}
          />
          <Route path="sessions" element={<IndividualSessionsPage />} />
          <Route path="profile" element={<IndividualProfilePage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute portal="organization" />}>
        <Route path="/dashboard/organization" element={<OrgDashboardLayout />}>
          <Route index element={<OrgOverviewPage />} />
          <Route path="employees" element={<OrgEmployeesPage />} />
          <Route path="details" element={<OrgDetailsPage />} />
          <Route path="training-plan" element={<OrgTrainingPlanPage />} />
          <Route
            path="programme-request"
            element={<OrgProgrammeRequestPage />}
          />
          <Route
            path="assigned-trainings"
            element={<OrgAssignedTrainingsPage />}
          />
          <Route
            path="training-payment"
            element={<OrgTrainingPaymentPage />}
          />
          <Route
            path="my-dashboard"
            element={<IndividualOverviewPage />}
          />
          <Route
            path="ongoing-trainings"
            element={<IndividualAssignedTrainingsPage />}
          />
          <Route path="study-material" element={<StudyMaterialPage />} />
          <Route path="evaluations" element={<TraineeEvaluationsPage />} />
          <Route
            path="training-conducted"
            element={<IndividualCompletedTrainingsPage />}
          />
          <Route
            path="certificates"
            element={<IndividualCertificatesPage />}
          />
          <Route path="profile" element={<IndividualProfilePage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute portal="individual" />}>
        <Route
          path="/dashboard/individual"
          element={<IndividualDashboardLayout />}
        >
          <Route index element={<IndividualOverviewPage />} />
          <Route
            path="training-plan"
            element={<IndividualTrainingPlanPage />}
          />
          <Route
            path="programme-request"
            element={<IndividualProgrammeRequestPage />}
          />
          <Route
            path="assigned-trainings"
            element={<IndividualAssignedTrainingsPage />}
          />
          <Route path="study-material" element={<StudyMaterialPage />} />
          <Route path="training-payment" element={<IndividualPaymentPage />} />
          <Route path="evaluations" element={<TraineeEvaluationsPage />} />
          <Route
            path="completed-trainings"
            element={<IndividualCompletedTrainingsPage />}
          />
          <Route
            path="certificates"
            element={<IndividualCertificatesPage />}
          />
          <Route path="sessions" element={<IndividualSessionsPage />} />
          <Route path="profile" element={<IndividualProfilePage />} />
        </Route>
      </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
