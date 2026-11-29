import axios from 'axios';

const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
const isLocalOrVercel =
  hostname === '' ||
  /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(hostname) ||
  /\.vercel\.app$/i.test(hostname);

export const PRODUCTION_API_BASE_URL = 'https://jewellery-shop-58zh.ethiodeploy.app/api';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || (isLocalOrVercel ? '/api' : PRODUCTION_API_BASE_URL),
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('jwl_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('jwl_token');
      localStorage.removeItem('jwl_user');
      if (!window.location.pathname.endsWith('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);
