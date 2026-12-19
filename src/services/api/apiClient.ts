import { STORAGE_KEYS } from '../../constants/config';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, message: string, code: string = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  const configured = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  return (configured && configured.trim()) || 'http://localhost:4010/api/v1';
}

export function getStoredAuthToken(): string | null {
  try {
    const raw =
      sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION) ||
      localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.token === 'string' ? parsed.token : null;
  } catch {
    return null;
  }
}

let unauthorizedHandler: (() => void) | null = null;
export function registerUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

function normalizeHttpError(status: number, payload: any): ApiError {
  const serverMsg = typeof payload?.error === 'string' ? payload.error : typeof payload?.message === 'string' ? payload.message : '';
  const serverCode = typeof payload?.code === 'string' ? payload.code : '';

  switch (status) {
    case 400:
      return new ApiError(400, serverMsg || 'Invalid request data. Please check your input.', serverCode || 'VALIDATION_ERROR', payload?.details);
    case 401:
      return new ApiError(401, serverMsg || 'Your session has expired or credentials are invalid.', serverCode || 'UNAUTHORIZED');
    case 403:
      return new ApiError(403, serverMsg || 'You do not have permission to perform this action.', serverCode || 'FORBIDDEN');
    case 404:
      return new ApiError(404, serverMsg || 'Requested resource was not found.', serverCode || 'NOT_FOUND');
    case 409:
      return new ApiError(409, serverMsg || 'This action conflicts with an existing record.', serverCode || 'CONFLICT');
    case 429:
      return new ApiError(429, serverMsg || 'Too many requests. Please wait a moment and try again.', serverCode || 'RATE_LIMITED');
    case 503:
      return new ApiError(503, serverMsg || 'Service is temporarily unavailable. Please try again later.', serverCode || 'SERVICE_UNAVAILABLE');
    default:
      return new ApiError(status, serverMsg || 'A server error occurred. Please try again.', serverCode || 'SERVER_ERROR');
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipAuthRedirect?: boolean;
}

export async function apiRequest<T = any>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    token,
    timeoutMs = 15000,
    signal,
    skipAuthRedirect = false,
  } = options;

  const baseUrl = getApiBaseUrl().replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${cleanPath}`;

  const authToken = token !== undefined ? token : getStoredAuthToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  try {
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });

    const payload = await res.json().catch(() => ({}));

    if (!res.ok) {
      if (res.status === 401 && !skipAuthRedirect && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw normalizeHttpError(res.status, payload);
    }

    return payload as T;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err?.name === 'AbortError') {
      throw new ApiError(0, 'Request timed out. Please check your connection and try again.', 'TIMEOUT');
    }
    throw new ApiError(0, 'Unable to connect to the server. Please check your network connection.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
