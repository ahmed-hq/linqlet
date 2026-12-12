import { vi } from 'vitest';

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export type Handler = (init?: RequestInit) => Response | Promise<Response>;

/** Routes fetch by `METHOD path`, falling back to `path` alone. Unknown routes throw. */
export function mockApi(handlers: Record<string, Handler>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).split('?')[0]!;
    const method = init?.method ?? 'GET';
    const handler = handlers[`${method} ${path}`] ?? handlers[path];
    if (!handler) throw new Error(`unexpected fetch ${method} ${path}`);
    return handler(init);
  });
}

export function calls(spy: ReturnType<typeof mockApi>, method: string, path: string) {
  return spy.mock.calls.filter(
    ([p, init]) => String(p).split('?')[0] === path && (init?.method ?? 'GET') === method,
  );
}

/** Puts jsdom at a URL before rendering, the way a refresh or a shared link would. */
export function visit(path: string) {
  window.history.replaceState(null, '', path);
}

export const LINK = {
  id: 'l1',
  slug: 'book-a-call',
  domain: null,
  destinationUrl: 'https://cal.com/ahmed',
  title: 'Book a call',
  description: 'Grab 15 minutes',
  coverKey: 'covers/u/aaa',
  coverVersion: 1,
  status: 'active' as 'active' | 'disabled',
  createdAt: '2026-12-12T00:00:00Z',
};
