import axios, { InternalAxiosRequestConfig } from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('ledgerguard_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // Generate unique correlation ID for every outgoing frontend request
  if (config.headers && !config.headers['X-Correlation-ID']) {
    const randomCorr = 'corr_client_' + Math.random().toString(36).substring(2, 10);
    config.headers['X-Correlation-ID'] = randomCorr;
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Clear token if expired or unauthorized
      if (!window.location.pathname.includes('/login')) {
        // Optional redirect or handle state
      }
    }
    return Promise.reject(error);
  }
);
