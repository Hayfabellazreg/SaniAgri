import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ForceChangePasswordPage } from './pages/ForceChangePasswordPage';
import { FarmersDashboardPage } from './pages/FarmersDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { FarmerPortalPage } from './pages/FarmerPortalPage';
import { FarmerSupportPage } from './pages/FarmerSupportPage';
import { AdminSupportPage } from './pages/AdminSupportPage';
import { SettingsPage } from './pages/SettingsPage';
import { CartographyPage } from './pages/CartographyPage';
import { SensorsPage } from './pages/SensorsPage';
import { AlertsPage } from './pages/AlertsPage';
import { HistoryPage } from './pages/HistoryPage';
import { CalendarPage } from './pages/CalendarPage';
import { ArrosagePage } from './pages/ArrosagePage';
import { DiagnosticPage } from './pages/DiagnosticPage';
import { SavedDiagnosticsPage } from './pages/SavedDiagnosticsPage';
import { SupportProvider } from './context/SupportContext';
import { NotificationProvider, useNotifications } from './context/NotificationContext';
import { NotificationButton } from './components/NotificationButton';

// Composant de route protégée avec vérification de rôle et blocage si première connexion requise
const ProtectedRoute: React.FC<{
  children: React.ReactElement;
  requiredRole?: 'Admin' | 'Farmer';
}> = ({ children, requiredRole }) => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="app-loading-screen">
        <div className="spinner-large" />
        <p>Vérification de la session SaniAgri...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Si le mot de passe doit obligatoirement être changé (première connexion)
  if (user?.mustChangePassword) {
    return <Navigate to="/force-change-password" replace />;
  }

  if (requiredRole === 'Admin' && user?.role === 'Farmer') {
    return <Navigate to="/farmer" replace />;
  }

  if (requiredRole === 'Farmer' && user?.role === 'Admin') {
    return <Navigate to="/" replace />;
  }

  return children;
};

// Route pour la définition obligatoire du premier mot de passe
const ForcePasswordRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Si le mot de passe est déjà sécurisé, rediriger vers le tableau de bord
  if (!user?.mustChangePassword) {
    return <Navigate to={user?.role === 'Farmer' ? '/farmer' : '/'} replace />;
  }

  return children;
};

// Route publique (redirige vers l'espace approprié si déjà connecté)
const PublicRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  if (isAuthenticated) {
    if (user?.mustChangePassword) {
      return <Navigate to="/force-change-password" replace />;
    }
    return <Navigate to={user?.role === 'Farmer' ? '/farmer' : '/'} replace />;
  }

  return children;
};

const GlobalNotificationAnchor: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const { notifications, markAsRead, markAllAsRead, deleteAlert } = useNotifications();

  if (!isAuthenticated || user?.mustChangePassword) return null;

  return (
    <div className="global-notif-anchor">
      <NotificationButton
        notifications={notifications}
        onMarkAsRead={markAsRead}
        onMarkAllAsRead={markAllAsRead}
        onDeleteAlert={deleteAlert}
      />
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NotificationProvider>
          <SupportProvider>
            <BrowserRouter>
              <GlobalNotificationAnchor />
              <Routes>
              {/* Routes d'authentification publiques */}
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <LoginPage />
                  </PublicRoute>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <PublicRoute>
                    <ForgotPasswordPage />
                  </PublicRoute>
                }
              />
              <Route
                path="/reset-password"
                element={
                  <PublicRoute>
                    <ResetPasswordPage />
                  </PublicRoute>
                }
              />

              {/* Route obligatoire de première connexion */}
              <Route
                path="/force-change-password"
                element={
                  <ForcePasswordRoute>
                    <ForceChangePasswordPage />
                  </ForcePasswordRoute>
                }
              />

              {/* Dashboard Principal Administrateur */}
              <Route
                path="/"
                element={
                  <ProtectedRoute requiredRole="Admin">
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Gestion des Exploitants Agricoles Protégée */}
              <Route
                path="/farmers"
                element={
                  <ProtectedRoute requiredRole="Admin">
                    <FarmersDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Cartographie et Gestion des Exploitations & Parcelles */}
              <Route
                path="/exploitations"
                element={
                  <ProtectedRoute>
                    <CartographyPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cartography"
                element={<Navigate to="/exploitations" replace />}
              />

              {/* Supervision des Capteurs IoT par Zone et Cartographie X/Y */}
              <Route
                path="/capteurs"
                element={
                  <ProtectedRoute>
                    <SensorsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sensors"
                element={<Navigate to="/capteurs" replace />}
              />

              {/* Alias /dashboard vers / */}
              <Route path="/dashboard" element={<Navigate to="/" replace />} />

              {/* Messages du support (Administrateur) */}
              <Route
                path="/support"
                element={
                  <ProtectedRoute requiredRole="Admin">
                    <AdminSupportPage />
                  </ProtectedRoute>
                }
              />

              {/* Contacter le support (Fermier) */}
              <Route
                path="/farmer/support"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <FarmerSupportPage />
                  </ProtectedRoute>
                }
              />

              {/* Réglages du compte (Fermier) */}
              <Route
                path="/farmer/settings"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />

              {/* Espace Fermier Protégé */}
              <Route
                path="/farmer"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <FarmerPortalPage />
                  </ProtectedRoute>
                }
              />

              {/* Sprint 3 — Pages Fermier IoT */}
              <Route
                path="/farmer/sensors"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <SensorsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/alerts"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <AlertsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/history"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <HistoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/calendar"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <CalendarPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/arrosage"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <ArrosagePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arrosage"
                element={<Navigate to="/farmer/arrosage" replace />}
              />
              <Route
                path="/history"
                element={
                  <ProtectedRoute requiredRole="Admin">
                    <HistoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/alerts"
                element={
                  <ProtectedRoute requiredRole="Admin">
                    <AlertsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/diagnostic"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <Navigate to="/farmer/diagnostic" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/diagnostic"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <DiagnosticPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/farmer/diagnostics"
                element={
                  <ProtectedRoute requiredRole="Farmer">
                    <SavedDiagnosticsPage />
                  </ProtectedRoute>
                }
              />

              {/* Fallback vers la racine */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </SupportProvider>
        </NotificationProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
