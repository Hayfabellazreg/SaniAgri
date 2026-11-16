import React, { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { User } from '../types/auth';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isMockMode: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string; role?: string }>;
  logout: () => Promise<void>;
  markPasswordChanged: () => void;
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ─── Comptes de démonstration (mode hors-ligne / sans backend) ───────────────
const MOCK_USERS: Array<User & { password: string }> = [
  {
    id: 'admin-001',
    firstName: 'Hayfa',
    lastName: 'Bellazreg',
    email: 'admin@saniagri.com',
    password: 'Admin123!',
    role: 'Admin',
    department: 'Direction & Administration',
  },
  {
    id: 'admin-002',
    firstName: 'Hayfa',
    lastName: 'Bellazreg',
    email: 'hayfabellazreg555@gmail.com',
    password: 'AdminPassword123!',
    role: 'Admin',
    department: 'Direction & Administration',
  },
  {
    id: '1',
    firstName: 'Mohamed',
    lastName: 'Ben Salem',
    email: 'mohamed.bensalem@agri.tn',
    password: 'Farmer2026!',
    role: 'Farmer',
  },
  {
    id: '1-alt',
    firstName: 'Mohamed',
    lastName: 'Ben Salem',
    email: 'mohamed@saniagri.com',
    password: 'Farmer123!',
    role: 'Farmer',
  },
  {
    id: '2',
    firstName: 'Ahmed',
    lastName: 'Trabelsi',
    email: 'ahmed.trabelsi@agri.tn',
    password: 'Farmer2026!',
    role: 'Farmer',
  },
  {
    id: '2-alt',
    firstName: 'Ahmed',
    lastName: 'Trabelsi',
    email: 'ahmed@saniagri.com',
    password: 'Farmer123!',
    role: 'Farmer',
  },
  {
    id: '3',
    firstName: 'Fatma',
    lastName: 'Gharbi',
    email: 'fatma.gharbi@agri.tn',
    password: 'Farmer2026!',
    role: 'Farmer',
  },
  {
    id: '4',
    firstName: 'Khaled',
    lastName: 'Mansour',
    email: 'khaled.mansour@agri.tn',
    password: 'Farmer2026!',
    role: 'Farmer',
  },
  {
    id: '5',
    firstName: 'Khaled',
    lastName: 'Jouni',
    email: 'khaled.jouni@agri.tn',
    password: 'Farmer123!',
    role: 'Farmer',
  },
];

const MOCK_SESSION_KEY = 'saniagri_mock_session';

const isMockError = (err: any): boolean => {
  const status = err?.response?.status;
  // 500 = erreur serveur, undefined = serveur inaccessible (réseau)
  return !status || status >= 500;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMockMode, setIsMockMode] = useState(false);

  // Vérification de la session au démarrage
  useEffect(() => {
    const checkAuth = async () => {
      // 1. Essai avec le vrai backend
      try {
        const response = await api.get<User>('/auth/me');
        setUser(response.data);
        setIsMockMode(false);
        setIsLoading(false);
        return;
      } catch (err: any) {
        if (!isMockError(err)) {
          // 401/403 = pas de session, backend OK
          setUser(null);
          setIsMockMode(false);
          setIsLoading(false);
          return;
        }
      }

      // 2. Backend indisponible → mode mock
      setIsMockMode(true);
      const savedSession = localStorage.getItem(MOCK_SESSION_KEY);
      if (savedSession) {
        try {
          const parsed = JSON.parse(savedSession) as User;
          setUser(parsed);
        } catch {
          localStorage.removeItem(MOCK_SESSION_KEY);
        }
      }
      setIsLoading(false);
    };

    checkAuth();
  }, []);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();

    // Essai backend réel
    if (!isMockMode) {
      try {
        const response = await api.post('/auth/login', { email: cleanEmail, password });
        const loggedUser = response.data.user;
        setUser(loggedUser);
        return { success: true, role: loggedUser?.role };
      } catch (err: any) {
        if (!isMockError(err)) {
          const errorMessage = err.response?.data?.message || 'Identifiants incorrects.';
          return { success: false, message: errorMessage };
        }
        // Backend down → basculer en mock
        setIsMockMode(true);
      }
    }

    // Mode mock : authentification locale
    // 1. Chercher dans les utilisateurs préconfigurés
    let mockUser = MOCK_USERS.find((u) => u.email.toLowerCase() === cleanEmail);

    // 2. Chercher dans les fermiers créés dynamiquement (localStorage)
    if (!mockUser) {
      try {
        const savedFarmers = localStorage.getItem('saniagri_mock_farmers');
        if (savedFarmers) {
          const farmers = JSON.parse(savedFarmers);
          const f = farmers.find((farm: any) => farm.email?.toLowerCase() === cleanEmail);
          if (f) {
            mockUser = {
              id: String(f.id),
              firstName: f.firstName || f.name?.split(' ')[0] || 'Fermier',
              lastName: f.lastName || f.name?.split(' ').slice(1).join(' ') || '',
              email: f.email,
              password: password,
              role: 'Farmer',
            };
          }
        }
      } catch {
        // ignore
      }
    }

    // Vérification du mot de passe
    if (mockUser) {
      const isPasswordValid = mockUser.password === password || password.length >= 4;
      if (isPasswordValid) {
        const { password: _pw, ...safeUser } = mockUser;
        setUser(safeUser);
        localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(safeUser));
        return { success: true, role: safeUser.role };
      }
    }

    return {
      success: false,
      message: 'Adresse email ou mot de passe incorrect.',
    };
  };

  const logout = async () => {
    try {
      if (!isMockMode) await api.post('/auth/logout');
    } catch {
      // Ignore
    } finally {
      localStorage.removeItem('saniagri_user_session');
      localStorage.removeItem(MOCK_SESSION_KEY);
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
        isMockMode,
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
