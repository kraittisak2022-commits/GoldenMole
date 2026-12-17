import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import { RequireAuth } from './auth/RequireAuth';
import AppShell from './components/AppShell';
import AuditLogsPage from './pages/AuditLogsPage';
import CategoriesPage from './pages/CategoriesPage';
import ClaimPage from './pages/ClaimPage';
import CompanyLedgerPage from './pages/CompanyLedgerPage';
import DashboardPage from './pages/DashboardPage';
import FleetPage from './pages/FleetPage';
import FleetStatementPage from './pages/FleetStatementPage';
import FuelPage from './pages/FuelPage';
import LandDealsPage from './pages/LandDealsPage';
import LedgerPage from './pages/LedgerPage';
import LoginPage from './pages/LoginPage';
import MastersPage from './pages/MastersPage';
import PartnerBReportPage from './pages/PartnerBReportPage';
import PayrollPage from './pages/PayrollPage';
import PayslipPage from './pages/PayslipPage';
import ProjectsPage from './pages/ProjectsPage';
import ReimbursementsPage from './pages/ReimbursementsPage';
import ReportsPage from './pages/ReportsPage';
import WalletPage from './pages/WalletPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/claim/:token" element={<ClaimPage />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="ledger" element={<LedgerPage />} />
            <Route path="company-ledger" element={<CompanyLedgerPage />} />
            <Route path="wallet" element={<WalletPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="fuel" element={<FuelPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="partner-b" element={<PartnerBReportPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="reimbursements" element={<ReimbursementsPage />} />
            <Route path="payroll" element={<PayrollPage />} />
            <Route path="payroll/:id/payslip" element={<PayslipPage />} />
            <Route path="fleet" element={<FleetPage />} />
            <Route path="fleet/:id/statement" element={<FleetStatementPage />} />
            <Route path="land" element={<LandDealsPage />} />
            <Route path="masters" element={<MastersPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
