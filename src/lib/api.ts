/** Shape of `GET /api/health`. */
export interface Health {
  ok: boolean;
  env: string;
}

/**
 * Thin fetch wrapper for the Worker API. Same origin in every environment,
 * because the SPA and the API are served by one Worker.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { accept: 'application/json', ...init?.headers },
    ...init,
  });

  if (!res.ok) {
    throw new Error(`api ${path} failed: ${res.status}`);
  }

  return (await res.json()) as T;
}

export const getHealth = () => api<Health>('/health');
