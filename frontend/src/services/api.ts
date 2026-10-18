import axios from 'axios';

// Instance Axios configurée pour l'API SaniAgri
const api = axios.create({
  baseURL: '/api',
  withCredentials: true, // Crucial pour envoyer automatiquement les cookies HttpOnly (saniagri_token)
  headers: {
    'Content-Type': 'application/json',
  },
});

// Intercepteur de réponse pour gérer l'expiration de session (401)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Si la session expire et qu'on n'est pas déjà sur la page de login
    if (error.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('saniagri_user_session');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
