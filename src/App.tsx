import "./App.css";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";
import type { UserRole } from "./types";
import { Suspense, lazy } from "react";
import { Page } from "./components/common/Page";
import { LoadingState } from "./components/common/states";

const ReportsPage = lazy(() => import("./pages/admin/reports/ReportsPage"));
import { DashboardLayout } from "./components/layout/Dashboard";
import { AdminApprovalsPage } from "./pages/admin/approval/ApprovalsPage";
import AdminDashboard from "./pages/admin/dashboard/dashboardPage";
import { AdminUsersPage } from "./pages/admin/users/UsersPage";
import TrainerDashboard from "./pages/trainer/dashboard/dashboard";
import { ProblemsPage } from "./pages/common/problem/ProblemsPage";
import { ProblemDetailsPage } from "./pages/common/problem/ProblemDetailsPage";
import GroupsPage from "./pages/common/group/groupPage";
import ContestsPage from "./pages/common/contest/contestPage";
import StudentContestsPage from "./pages/student/contest/ContestsPage";
import { ProblemBank } from "./pages/student/problem/ProblemsPage";
import { MySubmissions } from "./pages/student/problem/SubmissonsPage";
import { StudentProblemDetailsPage } from "./pages/student/problem/StudentProblemDetailsPage";
import { StudentMySolutionDetailsPage } from "./pages/student/problem/StudentMySolutionDetailsPage";
import ProfilePage from "./pages/common/profile/profilePage";
import UserProfilePage from "./pages/common/profile/UserProfilePage";
import HelpCenterPage from "./pages/common/help/HelpCenterPage";
import StudentGroupsPage from "./pages/student/group/GroupsPage";
import StudentDashboardPage from "./pages/student/dashboard/dashboard";
import Signup from "./components/Credentials/signup/signup";
import Login from "./components/Credentials/Login/login";
import ForgotPassword from "./components/Credentials/ForgotPassword/forgotPassword";
import ResetPassword from "./components/Credentials/ResetPassword/resetPassword";
import LinkConfirm from "./components/Credentials/LinkConfirm/linkConfirm";
import ChangePasswordPage from "./components/Credentials/ChangePassword/changePassword";
import AccountSettingsPage from "./pages/common/settings/AccountSettingsPage";
import { CHANGE_PASSWORD_PATH } from "./services/authService";
import { AuthProvider, useAuth } from "./services/AuthContext";
import { DirectionProvider } from "./providers/DirectionProvider";
import { NotificationHost } from "./components/common/notifications";

// Defined at module level: a component declared inside App would be a new type on every
// render of App, so each auth update would remount (and reset) the whole page below it.
function RequireRole({ allow }: { allow: UserRole[] }) {
  const { role } = useAuth();
  if (!role || !allow.includes(role)) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}

function AppRoutes() {
  const { role, userName, token, mustChangePassword } = useAuth();

  return (
    <Routes>
      <Route path="/credentials/login" element={<Login />} />
      <Route path="/credentials/signup" element={<Signup />} />
      <Route path="/credentials/forgot-password" element={<ForgotPassword />} />
      <Route path="/credentials/reset-password" element={<ResetPassword />} />
      <Route path="/credentials/resend-verification" element={<ForgotPassword mode="verification" />} />
      <Route path={CHANGE_PASSWORD_PATH} element={<ChangePasswordPage />} />

      {/* Links sent by e-mail (paths fixed by the backend's AccountLinks). */}
      <Route path="/verify-email" element={<LinkConfirm mode="verify" />} />
      <Route path="/confirm-email-change" element={<LinkConfirm mode="emailChange" />} />
      <Route path="/activate-account" element={<ResetPassword mode="activate" />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route
        path="/*"
        element={
          !token || !role ? (
            <Navigate to="/credentials/login" replace />
          ) : mustChangePassword ? (
            <Navigate to={CHANGE_PASSWORD_PATH} replace />
          ) : (
            <DashboardLayout role={role} userName={userName ?? ""}>
              <Routes>
                {/* Admin-only */}
                <Route element={<RequireRole allow={["Admin"]} />}>
                  <Route path="/admin/dashboard" element={<AdminDashboard />} />
                  <Route path="/admin/users" element={<AdminUsersPage />} />
                  <Route
                    path="/admin/approvals"
                    element={<AdminApprovalsPage />}
                  />
                  <Route
                    path="/admin/announcements"
                    element={<Page title="Announcements" />}
                  />
                  <Route path="/admin/groups" element={<GroupsPage />} />
                  <Route path="/admin/contests" element={<ContestsPage />} />
                  <Route path="/admin/problems" element={<ProblemsPage />} />
                  <Route
                    path="/admin/problems/:problemId"
                    element={<ProblemDetailsPage />}
                  />
                  <Route
                    path="/admin/reports"
                    element={
                      <Suspense fallback={<LoadingState />}>
                        <ReportsPage />
                      </Suspense>
                    }
                  />
                  <Route path="/admin/profile" element={<ProfilePage />} />
                  <Route path="/admin/help" element={<HelpCenterPage />} />
                </Route>

                {/* Trainer-only */}
                <Route element={<RequireRole allow={["Trainer"]} />}>
                  <Route
                    path="/trainer/dashboard"
                    element={<TrainerDashboard />}
                  />
                  <Route path="/trainer/groups" element={<GroupsPage />} />
                  <Route path="/trainer/contests" element={<ContestsPage />} />
                  <Route path="/trainer/problems" element={<ProblemsPage />} />
                  <Route
                    path="/trainer/problems/:problemId"
                    element={<ProblemDetailsPage />}
                  />
                  <Route path="/trainer/profile" element={<ProfilePage />} />
                  <Route path="/trainer/help" element={<HelpCenterPage />} />
                </Route>

                {/* Student-only */}
                <Route element={<RequireRole allow={["Student"]} />}>
                  <Route
                    path="/student/dashboard"
                    element={<StudentDashboardPage />}
                  />
                  <Route
                    path="/student/groups"
                    element={<StudentGroupsPage />}
                  />
                  <Route
                    path="/student/contests"
                    element={<StudentContestsPage />}
                  />
                  <Route path="/student/problems" element={<ProblemBank />} />
                  <Route
                    path="/student/problems/submissions"
                    element={<MySubmissions />}
                  />
                  <Route path="/student/my-solutions" element={<MySubmissions />} />
                  <Route
                    path="/student/my-solutions/:problemId"
                    element={<StudentMySolutionDetailsPage />}
                  />
                  <Route
                    path="/student/problems/:problemId"
                    element={<StudentProblemDetailsPage />}
                  />
                  <Route path="/student/profile" element={<ProfilePage />} />
                </Route>

                <Route
                  path="/settings"
                  element={<AccountSettingsPage />}
                />
                <Route path="/profile/:type/:id" element={<UserProfilePage />} />

                <Route
                  path="/"
                  element={
                    <Navigate
                      to={
                        role === "Admin"
                          ? "/admin/dashboard"
                          : role === "Trainer"
                            ? "/trainer/dashboard"
                            : "/student/dashboard"
                      }
                      replace
                    />
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </DashboardLayout>
          )
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <DirectionProvider>
      <AuthProvider>
        <Router>
          <AppRoutes />
        </Router>
        <NotificationHost />
      </AuthProvider>
    </DirectionProvider>
  );
}

export default App;
