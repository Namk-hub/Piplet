// Purpose: JSON POST helper with timeouts, exponential backoff retries, HttpError, and sleep().

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class HttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, statusText: string, body: string) {
    const detail = body ? `: ${body.slice(0, 300)}` : "";
    super(`HTTP ${status} ${statusText}${detail}`);
    this.name = "HttpError";
    this.status = status;
    this.body = body;
  }
}

export interface RetryRequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof HttpError) {
    return err.status === 408 || err.status === 429 || err.status >= 500;
  }
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return true;
    }
    if (err instanceof TypeError) {
      return true;
    }
  }
  return false;
}

/**
 * Sends a JSON POST request with a per-attempt timeout and exponential backoff
 * retries for transient network, timeout, rate-limit (429), and 5xx errors.
 */
export async function postJsonWithRetry<T>(
  url: string,
  body: unknown,
  options: RetryRequestOptions = {}
): Promise<T> {
  const {
    headers = {},
    timeoutMs = 30_000,
    retries = 2,
    baseDelayMs = 1_000,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HttpError(res.status, res.statusText, text);
      }

      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (attempt < retries && isRetryableError(err)) {
        const jitter = Math.floor(Math.random() * 250);
        await sleep(baseDelayMs * 2 ** attempt + jitter);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}
