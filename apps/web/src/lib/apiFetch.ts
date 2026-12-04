export const SCADA_UNAUTHORIZED_EVENT = 'scada:unauthorized';

/**
 * Notify AuthContext when any authenticated API call returns HTTP 401 so
 * expired server sessions redirect cleanly to /login instead of showing stale error banners.
 */
export function notifyIfUnauthorized(response: Response): Response {
  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SCADA_UNAUTHORIZED_EVENT));
  }
  return response;
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, {
    credentials: 'include',
    ...init,
  });
  return notifyIfUnauthorized(response);
}
