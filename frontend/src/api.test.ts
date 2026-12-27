import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, getSession, login, ApiError } from './api';
afterEach(() => vi.unstubAllGlobals());
describe('control-plane API boundary', () => {
  it('sends the current CSRF token and same-origin cookies with a mutation', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true, csrfToken: 'fresh-csrf' })),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetcher);
    await getSession();
    await api('/integrity/scrub', { method: 'POST' });
    const [, options] = fetcher.mock.calls[1];
    expect(options.credentials).toBe('same-origin');
    expect(options.headers.get('X-CSRF-TOKEN')).toBe('fresh-csrf');
  });
  it('preserves multipart boundaries instead of adding a JSON content type', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetcher);
    const form = new FormData();
    form.append('file', new Blob(['real bytes']), 'file.txt');
    await api('/objects', { method: 'POST', body: form });
    expect(fetcher.mock.calls[0][1].headers.has('Content-Type')).toBe(false);
  });
  it('refreshes the token after authentication changes the session', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: 'before', authenticated: false })),
      )
      .mockResolvedValueOnce(new Response('{}'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ csrfToken: 'after', authenticated: true, username: 'admin' }),
        ),
      );
    vi.stubGlobal('fetch', fetcher);
    const session = await login('admin', 'a&b');
    expect(session.authenticated).toBe(true);
    expect(fetcher.mock.calls[1][1].body).toBe('username=admin&password=a%26b');
    expect(fetcher.mock.calls[1][1].headers.get('X-CSRF-TOKEN')).toBe('before');
  });
  it('exposes quorum errors without disguising them as successful responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ message: 'Write quorum unavailable' }), { status: 503 }),
        ),
    );
    await expect(api('/objects', { method: 'POST' })).rejects.toMatchObject({
      message: 'Write quorum unavailable',
      status: 503,
    });
  });
  it('handles non-JSON proxy failures and empty success responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('upstream down', { status: 502 }))
        .mockResolvedValueOnce(new Response(null, { status: 204 })),
    );
    await expect(api('/nodes')).rejects.toBeInstanceOf(ApiError);
    expect(await api('/auth/logout', { method: 'POST' })).toBeUndefined();
  });
});
