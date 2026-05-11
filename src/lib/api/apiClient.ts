import { useAuthStore } from '../store/authStore';
import { getCookie, removeCookie } from '../utils/cookieUtils';

const API_BASE_URL = '/api';

interface RequestOptions extends RequestInit {
  headers?: Record<string, string>;
}

export async function fetchApi(endpoint: string, options: RequestOptions = {}) {
  // Try to get token from cookie first, then fallback to authStore
  const token = getCookie('access_token') || useAuthStore.getState().token;
  
  const isFormData = options.body instanceof FormData;
  
  const headers = {
    ...(!isFormData && { 'Content-Type': 'application/json' }),
    'Accept': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
    ...options.headers,
  };

  // Ensure endpoint has trailing slash to prevent Django APPEND_SLASH redirects.
  // Without this, Django redirects /path -> /path/ and the redirect URL leaks
  // the raw http:// backend URL, causing Mixed Content errors in production.
  let normalizedEndpoint = endpoint;
  if (!endpoint.startsWith('http')) {
    // Split off query string, add trailing slash to path, reassemble
    const [path, query] = endpoint.split('?');
    const slashedPath = path.endsWith('/') ? path : `${path}/`;
    normalizedEndpoint = query ? `${slashedPath}?${query}` : slashedPath;
  }

  const url = normalizedEndpoint.startsWith('http') ? normalizedEndpoint : `${API_BASE_URL}${normalizedEndpoint}`;

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (response.status === 401) {
      console.warn('[v0] Unauthorized! Redirecting to login...');
      
      // Clear auth state and storage
      useAuthStore.getState().logout();
      removeCookie('access_token');
      
      // Force redirect to login page if not already there
      if (!window.location.pathname.includes('/login')) {
        const locale = window.location.pathname.split('/')[1] || 'en';
        const targetUrl = `/${locale}/login`;
        window.location.href = targetUrl;
      }
      
      throw new Error('Unauthorized');
    }

    return response;
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      throw error;
    }
    console.error(`[v0] API call failed: ${url}`, error);
    throw error;
  }
}
