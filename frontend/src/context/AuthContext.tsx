import React, { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { User } from '../types/auth';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string; role?: string }>;
  logout: () => Promise<void>;
  markPasswordChanged: () => void;
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Vérification de la session active au chargement de l'application via le cookie HttpOnly
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await api.get<User>('/auth/me');
        setUser(response.data);
      } catch {
        // Aucune session active ou cookie expiré
        localStorage.removeItem('saniagri_user_session');
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      const loggedUser = response.data.user;
      setUser(loggedUser);
      return { success: true, role: loggedUser?.role };
    } catch (err: any) {
      const errorMessage =
        err.response?.data?.message || 'Identifiants incorrects ou serveur indisponible.';
      return { success: false, message: errorMessage };
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore les erreurs de déconnexion
    } finally {
      localStorage.removeItem('saniagri_user_session');
      setUser(null);
      window.location.href = '/login';
    }
  };

  const markPasswordChanged = () => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : null));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        markPasswordChanged,
        updateUser: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
