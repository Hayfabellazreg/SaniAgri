import axios from 'axios';

const rawBackendUrl = (import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');

export const API_BASE_URL = rawBackendUrl ? `${rawBackendUrl}/api` : '/api';
export const SUPPORT_HUB_URL = rawBackendUrl ? `${rawBackendUrl}/hubs/support` : '/hubs/support';

// Instance Axios configurée pour l'API SaniAgri
const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Crucial pour envoyer automatiquement les cookies HttpOnly (saniagri_token)
  headers: {
    'Content-Type': 'application/json',
  },
});

// Intercepteur de réponse pour gérer la sécurité et les statuts HTTP clés (401, 429)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 1. Session expirée ou non authentifié (401)
    // Ne JAMAIS rediriger si l'utilisateur est déjà sur une page publique (login, reset-password, forgot-password)
    const publicRoutes = ['/login', '/forgot-password', '/reset-password', '/force-change-password'];
    const currentPath = window.location.pathname;
    const isPublicRoute = publicRoutes.some((route) => currentPath.startsWith(route));

    const isMockSession = Boolean(localStorage.getItem('saniagri_mock_session'));

    if (error.response?.status === 401 && !isPublicRoute && !isMockSession) {
      localStorage.removeItem('saniagri_user_session');
      window.location.href = '/login';
    }

    // 2. Protection Anti-Brute-Force / Rate Limiting (429 Too Many Requests)
    if (error.response?.status === 429) {
      const serverMsg = error.response.data?.message;
      const rateLimitMessage = serverMsg || 'Trop de requêtes. Veuillez patienter 1 minute avant de réessayer.';
      if (error.response.data && typeof error.response.data === 'object') {
        error.response.data.message = rateLimitMessage;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
