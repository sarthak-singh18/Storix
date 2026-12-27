import type { Session } from './types';
let csrf = '';
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    typeof options.body === 'string' &&
    !headers.has('Content-Type')
  )
    headers.set('Content-Type', 'application/json');
  if (options.method && !['GET', 'HEAD'].includes(options.method))
    headers.set('X-CSRF-TOKEN', csrf);
  const res = await fetch('/api/v1' + path, { ...options, headers, credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body.message || message;
    } catch {
      /* Proxy errors may be plain text. */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}
export async function getSession() {
  const session = await api<Session>('/auth/session');
  csrf = session.csrfToken;
  return session;
}
export async function login(username: string, password: string) {
  await getSession();
  await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }).toString(),
  });
  return getSession();
}
export async function logout() {
  await api('/auth/logout', { method: 'POST' });
  return getSession();
}
export async function downloadObject(id: string, name: string, version?: number) {
  const res = await fetch(`/api/v1/objects/${id}${version ? `?version=${version}` : ''}`);
  if (!res.ok) {
    let message = 'Download failed';
    try {
      message = (await res.json()).message;
    } catch {}
    throw new ApiError(message, res.status);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
