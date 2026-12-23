# 05: Limit login attempts

**Spec:** [Authentication](../spec.md)

**What to build:** After repeated failed logins for one email, login for that email is blocked for a short time, so that passwords are harder to guess. The response tells the User when to try again.

**Blocked by:** 02-login

**Status:** ready-for-agent

- [ ] The first five consecutive failed attempts for one email answer 401. Then login for that email is blocked for 3 minutes.
- [ ] During the block, every attempt answers 429 `TOO_MANY_REQUESTS` with a `Retry-After` header, even with the correct password.
- [ ] Login works again when the block ends, and the counter starts from zero.
- [ ] A successful login resets the counter. The counter also resets 3 minutes after the last failure.
- [ ] Unknown emails are counted and blocked in the same way.
- [ ] Emails that differ only in letter case or surrounding whitespace share one counter. Other emails are not affected.
- [ ] Parallel requests cannot exceed the limit, because an attempt is counted before the password is compared.
- [ ] Requests that answer 400 or 413 are not counted.
- [ ] Existing sessions keep working during a block.
- [ ] Counters live in memory, and stale counters are removed.
- [ ] The README describes the limit.
- [ ] Tests cover this behavior through HTTP requests, with a fake clock for the 3 minutes.
