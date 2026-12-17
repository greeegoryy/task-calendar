import { Capacitor, CapacitorHttp } from '@capacitor/core';

export const isIOS = Capacitor.getPlatform() === 'ios';

const iosApi = isIOS
  ? new URL(import.meta.env.VITE_IOS_API_ORIGIN ?? 'https://dailyflow-app.duckdns.org')
  : null;

if (iosApi && iosApi.protocol !== 'https:') {
  throw new Error('The iOS API must use HTTPS.');
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function iosActivationToken(link: string): string | null {
  try {
    const url = new URL(link.trim());
    if (url.origin === iosApi?.origin &&
        (url.pathname === '/activate' || url.pathname === '/activate/')) {
      return url.searchParams.get('token');
    }
  } catch {
    // An incomplete paste is not a valid activation link yet.
  }
  return null;
}

function checkAbort(signal?: AbortSignal | null) {
  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', navigator.language);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (iosApi) {
    checkAbort(options.signal);

    // URLSession keeps the server's HttpOnly session cookie on the native side.
    // The existing origin check also applies to requests from the iOS app.
    headers.set('Origin', 'capacitor://localhost');
    const response = await CapacitorHttp.request({
      url: iosApi.origin + '/api' + path,
      method: options.method ?? 'GET',
      headers: Object.fromEntries(headers),
      data: options.body,
      disableRedirects: true,
      connectTimeout: 10000,
      readTimeout: 15000
    });

    checkAbort(options.signal);

    if (response.status < 200 || response.status >= 300) {
      throw new ApiError(response.status, `HTTP ${response.status}: ${JSON.stringify(response.data)}`);
    }

    return (response.status === 204 ? undefined : response.data) as T;
  }

  const response = await fetch('/api' + path, {
    ...options,
    credentials: 'include',
    headers
  });

  if (!response.ok) {
    const body = await response.text();
    throw new ApiError(response.status, `HTTP ${response.status}: ${body}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}
