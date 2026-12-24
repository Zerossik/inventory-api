import { ApiError } from '../api-error.js';

const MAX_FAILURES = 5;
/** The length of a block, and the time after the last failure when the counter resets. */
const RESET_AFTER_MS = 3 * 60 * 1000;

interface Counter {
  /** Consecutive failed attempts. */
  failures: number;
  lastFailureAt: number;
  /** Attempts whose password is still being compared. A reset does not forget them, because they can still fail. */
  inProgress: number;
}

/**
 * Limits consecutive failed logins for each email. Keeps the counters in memory.
 *
 * Failures and attempts in progress together never exceed the limit. So while an email is blocked, no attempt is in
 * progress, and a late success cannot end the block.
 */
export class LoginAttempts {
  readonly #counters = new Map<string, Counter>();

  /**
   * Runs the check and returns its result. The check returns undefined if the login fails. An error thrown by the check
   * is not counted as a failure. If the email has no attempts left, throws a 429 error and does not run the check.
   */
  async attempt<Result>(email: string, check: () => Promise<Result | undefined>): Promise<Result | undefined> {
    this.#removeStale();
    const counter = this.#counters.get(email) ?? { failures: 0, lastFailureAt: 0, inProgress: 0 };
    if (counter.failures + counter.inProgress >= MAX_FAILURES) {
      throw tooManyRequests(counter);
    }

    // Counted before the check, so that parallel attempts cannot exceed the limit.
    counter.inProgress++;
    this.#counters.set(email, counter);
    try {
      const result = await check();
      if (result !== undefined) {
        counter.failures = 0;
      } else {
        const now = Date.now();
        counter.failures = isExpired(counter, now) ? 1 : counter.failures + 1;
        counter.lastFailureAt = now;
      }
      return result;
    } finally {
      counter.inProgress--;
    }
  }

  /** Runs on each attempt, so no timer is needed. */
  #removeStale() {
    const now = Date.now();
    for (const [email, counter] of this.#counters) {
      if (counter.failures > 0 && isExpired(counter, now)) {
        counter.failures = 0;
      }
      if (counter.failures === 0 && counter.inProgress === 0) {
        this.#counters.delete(email);
      }
    }
  }
}

function isExpired({ lastFailureAt }: Counter, now: number): boolean {
  return now >= lastFailureAt + RESET_AFTER_MS;
}

function tooManyRequests({ failures, lastFailureAt }: Counter): ApiError {
  // Without a block, the attempts in progress take all the remaining places, and they end in a moment.
  const seconds = failures >= MAX_FAILURES ? Math.ceil((lastFailureAt + RESET_AFTER_MS - Date.now()) / 1000) : 1;
  return new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many login attempts, try again later', {
    'Retry-After': String(seconds),
  });
}
