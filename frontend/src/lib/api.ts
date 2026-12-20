import axios from 'axios';
import { getToken, clearAuthToken } from './auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: API_URL,
  // Bound ordinary requests so a hung backend/route surfaces an error
  // instead of spinning forever. The AI-response call overrides this to 60s
  // (see DebateContext.requestAIResponse).
  timeout: 30_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add a FRESH auth token.
// Previously this read the cached localStorage token via getAuthToken(), which
// expires after ~1h (Firebase ID token lifetime) while the Firebase session
// stays valid — every request then 401'd. getToken() calls
// auth.currentUser.getIdToken(), which returns a cached token while valid and
// transparently refreshes it once expired.
api.interceptors.request.use(
  async (config) => {
    try {
      const token = await getToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // No active Firebase user (e.g. logged out): send the request without
      // auth and let the backend's 401 handling below deal with it.
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid
      clearAuthToken();
      // Redirect to login (but not from the auth pages themselves, and not
      // during SSR where window does not exist).
      if (
        typeof window !== 'undefined' &&
        window.location.pathname !== '/login' &&
        window.location.pathname !== '/signup'
      ) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// API functions
export const debateAPI = {
  create: (data: { topic: string; mode: string; aiPersonality?: string }) =>
    api.post('/api/debate', data),

  getHistory: (params?: { page?: number; limit?: number; status?: string; search?: string }) =>
    api.get('/api/debate/history', { params }),

  getById: (id: string) =>
    api.get(`/api/debate/${id}`),

  addArgument: (id: string, data: { content: string; speaker: string; round: string }) =>
    api.post(`/api/debate/${id}/argument`, data),

  getAIResponse: (id: string, data: { side: string; personality?: string }) =>
    api.post(`/api/debate/${id}/respond`, data),

  updateStatus: (id: string, data: { status: string; winner?: string }) =>
    api.post(`/api/debate/${id}/status`, data),

  nextRound: (id: string) =>
    api.post(`/api/debate/${id}/next-round`),
};

export const voteAPI = {
  submit: (data: { debateId: string; selectedSide: string }) =>
    api.post('/api/vote', data),

  getVotes: (debateId: string) =>
    api.get(`/api/vote/${debateId}`),
};

export const authAPI = {
  verify: (token: string) =>
    api.post('/api/auth/verify', { token }),

  getProfile: () =>
    api.get('/api/auth/profile'),
};
