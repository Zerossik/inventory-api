## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five default triage roles plus a project `done` status, recorded as a `Status:` line. See `docs/agents/triage-labels.md`.

### Ticket completion

After implementation, a ticket waits for my review: leave its status unchanged and tell me it is ready. Complete it only when I say the review has passed:

1. Commit all of the ticket's uncommitted changes.
2. Set `Status: done` in the ticket file and commit that change.
3. Push the commits.

Write commit messages in English, in Conventional Commits format. In a ticket's commits, end the subject with the ticket number and name: `feat: add registration endpoint (01-register)`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
