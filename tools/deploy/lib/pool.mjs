// Runs many small asynchronous jobs a few at a time, with retries. Nothing here knows about R2.

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Runs `work(item, index)` for every item, at most `concurrency` at once, in the order of the list. When one job
 * fails, no new job starts; the jobs already running finish; then the first error is thrown. So a caller always
 * knows exactly which jobs completed.
 */
export async function runPool(items, work, { concurrency = 32 } = {}) {
  let next = 0;
  let failure = null;
  const runner = async () => {
    while (!failure && next < items.length) {
      const index = next++;
      try {
        await work(items[index], index);
      } catch (error) {
        failure ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, runner));
  if (failure) throw failure;
}

/** An error that a retry cannot cure (a refused key, a wrong hash, an answer that says "no"). */
export class FinalError extends Error {}

/**
 * Runs `attempt()` up to `attempts` times. The pause doubles after each failure (backoffMs, twice that, four
 * times that). A FinalError is thrown at once. The last error is thrown with the count of attempts in its message.
 */
export async function withRetry(what, attempt, { attempts = 5, backoffMs = 1000, pause = sleep, onRetry = () => {} } = {}) {
  for (let n = 1; ; n++) {
    try {
      return await attempt(n);
    } catch (error) {
      if (error instanceof FinalError) throw error;
      if (n >= attempts) throw new Error(`${what} failed on attempt ${n} of ${attempts}: ${error.message}`, { cause: error });
      const wait = backoffMs * 2 ** (n - 1);
      onRetry({ what, attempt: n, attempts, wait, error });
      await pause(wait);
    }
  }
}
