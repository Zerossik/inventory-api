# 04: View the Movement history of a Product

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User reads the Movements of one Product from newest to oldest, page by page, and sees what changed, when, and who recorded it.

**Blocked by:** 02 (Record an Income)

**Status:** ready-for-agent

- [ ] `GET /products/:id/movements` answers 200 with `{ "items": [...], "nextBefore": <id or null> }`, newest first by id. Each item has the Movement format from the spec.
- [ ] The history contains only Movements of the requested Product. Without Movements, `items` is empty and `nextBefore` is `null`.
- [ ] `limit` accepts 1–100 and is 50 by default. `before` returns only Movements with a lower id.
- [ ] `nextBefore` leads to the next page and is `null` on the last page, including when the last page is exactly full.
- [ ] An invalid `limit` or `before` answers 400 in the existing error format.
- [ ] Movements recorded between two page requests cause no repeated or missing items.
- [ ] Movements of different Users show the correct author, and an author who is now inactive is still shown.
- [ ] An unknown or malformed Product id answers 404. A request without a valid session answers 401.
- [ ] The README describes the endpoint and its pages.
