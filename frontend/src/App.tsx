import { MonitorPage } from "./pages/Monitors";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { useAuth } from "./lib/auth-context";
import { LoginPage, RegisterPage } from "./pages/Auth";
import { DashboardPage } from "./pages/Dashboard";
import { ApplicationsPage, ApplicationDetail } from "./pages/Applications";
import { ResourcesPage, ResourceDetail } from "./pages/Resources";
import { IncidentsPage, IncidentDetail } from "./pages/Incidents";
import { AlertRulesPage } from "./pages/AlertRules";
import { AgentsPage } from "./pages/Agents";

function Protected() {
  const { session } = useAuth();
  const location = useLocation();
  return session ? (
    <Layout />
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
  );
}
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<MonitorPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<Protected />}>
        <Route path="/overview" element={<DashboardPage />} />
        <Route path="/applications" element={<ApplicationsPage />} />
        <Route path="/applications/:id" element={<ApplicationDetail />} />
        <Route path="/resources" element={<ResourcesPage />} />
        <Route path="/resources/:id" element={<ResourceDetail />} />
        <Route path="/incidents" element={<IncidentsPage />} />
        <Route path="/incidents/:id" element={<IncidentDetail />} />
        <Route path="/alert-rules" element={<AlertRulesPage />} />
        <Route path="/agents" element={<AgentsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
