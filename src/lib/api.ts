/** Shape of `GET /api/health`. */
export interface Health {
  ok: boolean;
  env: string;
}

/** An `/api/*` error: `code` is the `{ error }` string the Worker returned. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** A human-readable message from the Worker, when it sent one (e.g. on 429). */
  readonly serverMessage: string | null;
  constructor(status: number, code: string, serverMessage: string | null = null) {
    super(code);
    this.status = status;
    this.code = code;
    this.serverMessage = serverMessage;
  }
}

/**
 * Thin fetch wrapper for the Worker API. Same origin in every environment,
 * because the SPA and the API are served by one Worker, so the session
 * cookie rides along. Non-2xx responses throw `ApiError` with the code; a
 * network failure throws `ApiError` with code `network`.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: { accept: 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError(0, 'network');
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
      message?: string;
    } | null;
    throw new ApiError(
      res.status,
      body?.error ?? body?.code ?? body?.message ?? `http_${res.status}`,
      body?.error ? (body.message ?? null) : null,
    );
  }

  return (await res.json()) as T;
}

export function postJson<T>(path: string, body: unknown, init?: RequestInit): Promise<T> {
  return sendJson<T>('POST', path, body, init);
}

export function sendJson<T>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body: unknown,
  init?: RequestInit,
): Promise<T> {
  return api<T>(path, {
    method,
    ...init,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const getHealth = () => api<Health>('/health');

// ---- Auth (Better Auth endpoints under /api/auth, plus /api/me) ----

export interface User {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface Me {
  user: User | null;
  /** True when this user's email is in the Worker's `ADMIN_EMAILS`. */
  isAdmin?: boolean;
  providers: { google: boolean; emailOtp: boolean };
}

export const getMe = () => api<Me>('/me');

export const sendSignInCode = (email: string) =>
  postJson<{ success: boolean }>('/auth/email-otp/send-verification-otp', {
    email,
    type: 'sign-in',
  });

export const signInWithCode = (email: string, otp: string) =>
  postJson<unknown>('/auth/sign-in/email-otp', { email, otp });

/** Starts Google OAuth; resolves with the URL to send the browser to. */
export const startGoogleSignIn = () =>
  postJson<{ url: string }>('/auth/sign-in/social', { provider: 'google', callbackURL: '/' });

export const signOut = () => postJson<unknown>('/auth/sign-out', {});

export const deleteAccount = () => api<{ ok: true }>('/account', { method: 'DELETE' });

// ---- Links ----

export interface Link {
  id: string;
  slug: string;
  domain: string | null;
  destinationUrl: string;
  title: string;
  description: string;
  coverKey: string | null;
  coverVersion: number;
  status: 'active' | 'disabled';
  createdAt: string;
}

export interface Unfurl {
  title: string | null;
  description: string | null;
  image: string | null;
}

export function unfurl(url: string, signal?: AbortSignal) {
  return api<Unfurl>(`/unfurl?url=${encodeURIComponent(url)}`, { signal });
}

export function uploadCover(cover: Blob) {
  return api<{ coverKey: string }>('/covers', {
    method: 'POST',
    headers: { 'content-type': cover.type || 'image/png' },
    body: cover,
  });
}

export interface CreateLinkInput {
  destinationUrl: string;
  slug?: string;
  title?: string;
  description?: string;
  coverKey?: string;
}

export const createLink = (input: CreateLinkInput) => postJson<Link>('/links', input);

// ---- Brand kit (LNK-8) ----

export type BrandTheme = 'light' | 'dark';

/** The seller profile every new cover starts from. */
export interface BrandKit {
  name: string;
  handle: string | null;
  headline: string | null;
  avatarKey: string | null;
  logoKey: string | null;
  avatarUrl: string | null;
  logoUrl: string | null;
  accentColor: string;
  theme: BrandTheme;
  updatedAt: string | null;
}

export interface BrandKitResponse {
  kit: BrandKit | null;
  profile: { name: string; image: string | null };
}

export interface SaveBrandKitInput {
  name: string;
  handle?: string | null;
  headline?: string | null;
  avatarKey: string | null;
  logoKey: string | null;
  accentColor: string;
  theme: BrandTheme;
  avatarFromProfile?: boolean;
}

export const getBrandKit = () => api<BrandKitResponse>('/brand-kit');

export const saveBrandKit = (input: SaveBrandKitInput) =>
  sendJson<{ kit: BrandKit }>('PUT', '/brand-kit', input);

// ---- Admin (LNK-9) ----

export interface AdminReport {
  id: string;
  slug: string;
  reason: string;
  details: string;
  reporterEmail: string | null;
  status: 'open' | 'resolved';
  createdAt: string;
  link: {
    id: string;
    destinationUrl: string | null;
    status: 'active' | 'disabled' | null;
    ownerId: string | null;
    ownerEmail: string | null;
  } | null;
}

export const listReports = () => api<{ reports: AdminReport[] }>('/admin/reports');

export const resolveReport = (id: string) =>
  postJson<{ ok: true }>(`/admin/reports/${encodeURIComponent(id)}/resolve`, {});

export const adminDisableLink = (id: string, reason: string) =>
  postJson<{ ok: true }>(`/admin/links/${encodeURIComponent(id)}/disable`, { reason });

export const adminDisableUser = (id: string, reason: string) =>
  postJson<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}/disable`, { reason });
