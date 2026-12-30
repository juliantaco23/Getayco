import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { RequireAdmin, RequireManager } from './auth/guards.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import CaseDetailPage from './pages/CaseDetailPage.jsx';
import CaseFormPage from './pages/CaseFormPage.jsx';
import CasesPage from './pages/CasesPage.jsx';
import CatalogPage from './pages/CatalogPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import WorkersPage from './pages/WorkersPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/admin" replace />} />
          <Route path="/admin/login" element={<LoginPage />} />
          <Route path="/admin" element={<RequireManager />}>
            <Route element={<AdminLayout />}>
              <Route index element={<Navigate to="casos" replace />} />
              <Route path="casos" element={<CasesPage />} />
              <Route path="casos/nuevo" element={<CaseFormPage />} />
              <Route path="casos/:id" element={<CaseDetailPage />} />
              <Route path="casos/:id/editar" element={<CaseFormPage />} />
              <Route path="catalogo" element={<CatalogPage />} />
              <Route path="trabajadores" element={<WorkersPage />} />
              <Route
                path="usuarios"
                element={
                  <RequireAdmin>
                    <UsersPage />
                  </RequireAdmin>
                }
              />
              <Route path="cambiar-contrasena" element={<ChangePasswordPage />} />
              <Route path="*" element={<Navigate to="/admin/casos" replace />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
