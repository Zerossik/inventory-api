## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five default triage roles plus a project `done` status, recorded as a `Status:` line. See `docs/agents/triage-labels.md`.

### Ticket completion

After implementation, a ticket waits for my review: leave its status unchanged and tell me it is ready. Complete it only when I say the review has passed, for example "I checked everything":

1. Set `Status: done` in the ticket file.
2. Commit all of the ticket's uncommitted changes, including the status, in one commit.

The commit stays local. Push only when I ask for it.

Write commit messages in English, in Conventional Commits format. In a ticket's commits, end the subject with the ticket number and name: `feat: add registration endpoint (01-register)`.

### Finished specs

Before you open a `.scratch/<feature>/spec.md`, check its status with `grep -m1 "Status:"`. Read only specs that are not `done`: a `done` spec is history, and the code, `GLOSSARY.md` and `docs/adr/` are the current source of truth. Open a `done` spec only when I ask for it.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
