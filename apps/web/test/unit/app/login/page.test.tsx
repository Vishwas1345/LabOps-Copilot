import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock('@/app/login/login-form', () => ({ LoginForm: () => null }));

const { default: LoginPage } = await import('@/app/login/page');

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage', () => {
  // Negative: a non-JSON providers reply hides Google instead of failing the page.
  it('renders without the Google button when the API answers with HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('<html>', { status: 200 })));

    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain('Sign in');
    expect(html).not.toContain('Sign in with Google');
  });

  it('bounds both API calls with a timeout', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('{}', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    await LoginPage({ searchParams: Promise.resolve({}) });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});
