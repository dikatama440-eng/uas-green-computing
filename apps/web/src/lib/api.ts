export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  const payload = (await response.json().catch(() => null)) as
    | { data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? 'HTTP_ERROR';
    const message =
      payload?.error?.message ??
      `Permintaan gagal dengan status ${response.status}.`;
    throw new ApiClientError(response.status, code, message);
  }

  if (!payload || payload.data === undefined) {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'Format respons server tidak sesuai.',
    );
  }

  return payload.data;
}
