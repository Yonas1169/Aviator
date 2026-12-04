// In-memory bearer token management (never persisted to localStorage/sessionStorage)
let memoryToken: string | null = null;

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || !API_BASE) {
    return url;
  }
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

export function resolveWsUrl(): string {
  if (API_BASE) {
    try {
      const parsed = new URL(API_BASE);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws`;
    } catch {
      // Fall back to current origin
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.method && options.method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(resolveApiUrl(url), {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function getAuthenticatedImageUrl(url: string): string {
  const resolved = resolveApiUrl(url);
  if (!memoryToken) return resolved;
  const sep = resolved.includes('?') ? '&' : '?';
  return `${resolved}${sep}token=${encodeURIComponent(memoryToken)}`;
}

export async function fetchAuthenticatedBlobUrl(url: string): Promise<string> {
  const authUrl = getAuthenticatedImageUrl(url);
  try {
    const headers = new Headers();
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch(authUrl, { headers });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) {
        return URL.createObjectURL(blob);
      }
    }
  } catch (err) {
    console.warn('Blob fetch failed, falling back to direct authenticated URL:', err);
  }
  return authUrl;
}

