const USER_AGENT = 'poe2-mcp-server/1.0.0 (MCP; Claude Desktop integration)';

/** Simple rate limiter: max N requests per window (ms). */
class RateLimiter {
  private timestamps: number[] = [];
  /** Promise-chain mutex: each wait() runs only after the previous one settles. */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private maxRequests: number,
    private windowMs: number,
  ) {}

  wait(): Promise<void> {
    const turn = this.queue.then(() => this.admit());
    this.queue = turn.catch(() => {});
    return turn;
  }

  private async admit(): Promise<void> {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);
    if (this.timestamps.length >= this.maxRequests) {
      const oldest = this.timestamps[0]!;
      const delay = this.windowMs - (now - oldest) + 50;
      await new Promise((r) => setTimeout(r, delay));
      const after = Date.now();
      this.timestamps = this.timestamps.filter((t) => after - t < this.windowMs);
    }
    this.timestamps.push(Date.now());
  }
}

/** Default timeout for upstream HTTP requests (ms). */
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * fetch() with an AbortController-based timeout.
 * Throws a clear error naming the URL and timeout duration when the deadline
 * is exceeded — these messages surface directly to the MCP client.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`Request to ${url} timed out after ${timeoutMs / 1000}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Generic JSON fetch with error handling and timeout. */
async function fetchJson<T>(
  url: string,
  limiter?: RateLimiter,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  if (limiter) await limiter.wait();
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    },
    timeoutMs,
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} from ${url}: ${body.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export { USER_AGENT, DEFAULT_TIMEOUT_MS, RateLimiter, fetchJson, fetchWithTimeout };
