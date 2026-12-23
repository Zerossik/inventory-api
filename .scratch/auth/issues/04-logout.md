# 04: Log out

**Spec:** [Authentication](../spec.md)

**What to build:** A User ends the current session. Its token stops working everywhere, even if someone copied it. The User's sessions on other devices keep working.

**Blocked by:** 03-require-authentication

**Status:** ready-for-agent

- [ ] `POST /auth/logout` with a valid session answers 204, deletes the session and clears the cookie.
- [ ] A token copied before logout answers 401 after it.
- [ ] Other sessions of the same User keep working.
- [ ] Logout without a valid session answers 401.
- [ ] After logout, the User can log in again.
- [ ] The README describes the endpoint.
- [ ] Tests cover this behavior through HTTP requests.
