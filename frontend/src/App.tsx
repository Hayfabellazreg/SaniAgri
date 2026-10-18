import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { FarmersDashboardPage } from './pages/FarmersDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { FarmerPortalPage } from './pages/FarmerPortalPage';

// Composant de route protégée avec vérification de rôle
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

  if (requiredRole === 'Admin' && user?.role === 'Farmer') {
    return <Navigate to="/farmer" replace />;
  }

  if (requiredRole === 'Farmer' && user?.role === 'Admin') {
    return <Navigate to="/" replace />;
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
    return <Navigate to={user?.role === 'Farmer' ? '/farmer' : '/'} replace />;
  }

  return children;
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Routes d'authentification */}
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

            {/* Dashboard Principal Administrateur (Sprint 1) */}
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

            {/* Alias /dashboard vers / */}
            <Route path="/dashboard" element={<Navigate to="/" replace />} />

            {/* Espace Fermier Protégé */}
            <Route
              path="/farmer"
              element={
                <ProtectedRoute requiredRole="Farmer">
                  <FarmerPortalPage />
                </ProtectedRoute>
              }
            />

            {/* Fallback vers la racine */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
