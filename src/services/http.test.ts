import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchJson, fetchWithTimeout, RateLimiter } from './http.js';

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A fetch mock that never resolves unless its abort signal fires. */
function neverResolvingFetch() {
  return vi.fn().mockImplementation(
    (_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('This operation was aborted', 'AbortError')),
        );
      }),
  );
}

describe('fetchJson', () => {
  it('returns parsed JSON on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: 42 }),
      }),
    );

    const result = await fetchJson<{ data: number }>('https://example.com/api');

    expect(result).toEqual({ data: 42 });
  });

  it('sends correct headers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({}),
      }),
    );

    await fetchJson('https://example.com/api');

    expect(fetch).toHaveBeenCalledWith('https://example.com/api', {
      headers: {
        'User-Agent': expect.stringContaining('poe2-mcp-server'),
        Accept: 'application/json',
      },
      signal: expect.any(AbortSignal),
    });
  });

  it('throws on non-OK response with status and body excerpt', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: () => Promise.resolve('Not Found'),
      }),
    );

    await expect(fetchJson('https://example.com/api')).rejects.toThrow('HTTP 404');
  });

  it('truncates long error bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('x'.repeat(500)),
      }),
    );

    await expect(fetchJson('https://example.com/api')).rejects.toThrow(/^HTTP 500/);
  });

  it('rejects with a timeout error naming the URL and duration when fetch hangs', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', neverResolvingFetch());

    const promise = fetchJson('https://example.com/api');
    const assertion = expect(promise).rejects.toThrow(
      'Request to https://example.com/api timed out after 15s',
    );
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
  });

  it('respects a custom timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', neverResolvingFetch());

    const promise = fetchJson('https://example.com/api', undefined, 2_000);
    const assertion = expect(promise).rejects.toThrow(
      'Request to https://example.com/api timed out after 2s',
    );
    await vi.advanceTimersByTimeAsync(2_000);
    await assertion;
  });
});

describe('fetchWithTimeout', () => {
  it('returns the response when fetch resolves in time', async () => {
    const response = { ok: true };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

    await expect(fetchWithTimeout('https://example.com/api')).resolves.toBe(response);
  });

  it('rejects with a timeout error when fetch hangs past the deadline', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', neverResolvingFetch());

    const promise = fetchWithTimeout('https://example.com/slow', {}, 5_000);
    const assertion = expect(promise).rejects.toThrow(
      'Request to https://example.com/slow timed out after 5s',
    );
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
  });

  it('passes through non-timeout fetch errors unchanged', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    await expect(fetchWithTimeout('https://example.com/api')).rejects.toThrow('ECONNREFUSED');
  });

  it('forwards headers and attaches an abort signal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));

    await fetchWithTimeout('https://example.com/api', { headers: { Accept: 'text/html' } });

    expect(fetch).toHaveBeenCalledWith('https://example.com/api', {
      headers: { Accept: 'text/html' },
      signal: expect.any(AbortSignal),
    });
  });
});

describe('RateLimiter', () => {
  it('admits sequential calls under the limit without delay', async () => {
    vi.useFakeTimers();
    const limiter = new RateLimiter(3, 1_000);

    let resolved = 0;
    const all = Promise.all(
      [1, 2, 3].map(() => limiter.wait().then(() => resolved++)),
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(resolved).toBe(3);
    await all;
  });

  it('does not admit concurrent callers beyond the limit within one window', async () => {
    vi.useFakeTimers();
    const limiter = new RateLimiter(2, 1_000);

    const resolved: number[] = [];
    const all = Promise.all(
      [1, 2, 3, 4].map((i) => limiter.wait().then(() => resolved.push(i))),
    );

    // Concurrent burst: only the first two may pass immediately.
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toEqual([1, 2]);

    // Still blocked until the window expires.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(resolved).toEqual([1, 2]);

    // Window expired (plus the 50ms cushion): remaining callers admitted.
    await vi.advanceTimersByTimeAsync(50);
    expect(resolved).toEqual([1, 2, 3, 4]);
    await all;
  });

  it('admits callers in FIFO order', async () => {
    vi.useFakeTimers();
    const limiter = new RateLimiter(1, 500);

    const order: number[] = [];
    const all = Promise.all(
      [1, 2, 3].map((i) => limiter.wait().then(() => order.push(i))),
    );

    await vi.advanceTimersByTimeAsync(2_000);
    expect(order).toEqual([1, 2, 3]);
    await all;
  });
});
