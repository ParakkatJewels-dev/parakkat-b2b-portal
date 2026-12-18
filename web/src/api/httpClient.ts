import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/authStore';
import { getSessionSlot } from '../store/sessionSlot';

// The API is served by this same Next.js app (app/api/[...path]), so it is always same-origin.
const baseURL = '/api';

export const httpClient = axios.create({
  baseURL,
  withCredentials: true, // sends the httpOnly refresh cookie
});

httpClient.interceptors.request.use((config) => {
  const { accessToken } = useAuthStore.getState();
  if (accessToken) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  // Which tab's sign-in this is (see store/sessionSlot.ts).
  config.headers.set('X-Session-Slot', getSessionSlot());
  return config;
});

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

let refreshPromise: Promise<string> | null = null;

/**
 * Trades the refresh cookie for a new access token. Concurrent callers share one request: each
 * refresh rotates the cookie, so a second request racing the first would present a used token.
 */
export async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(
        `${baseURL}/auth/refresh`,
        {},
        { withCredentials: true, headers: { 'X-Session-Slot': getSessionSlot() } },
      )
      .then((res) => res.data.accessToken as string)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

httpClient.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    // A 401 from these is the answer itself (wrong password, wrong code, expired login), not an
    // expired access token — refreshing and retrying would only repeat the failed attempt.
    const isAuthEndpoint = ['/auth/login', '/auth/refresh', '/auth/mfa/verify'].some((path) => config?.url?.includes(path));

    if (error.response?.status === 401 && config && !config._retried && !isAuthEndpoint) {
      config._retried = true;
      try {
        const newAccessToken = await refreshAccessToken();
        useAuthStore.getState().setAccessToken(newAccessToken);
        config.headers.set('Authorization', `Bearer ${newAccessToken}`);
        return httpClient.request(config);
      } catch (refreshErr) {
        useAuthStore.getState().clearSession();
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  },
);
