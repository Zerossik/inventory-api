# 02: Record an Income

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User records an Income of a Product, and its Balance grows by exactly that quantity. The Movement names the User who recorded it and the time.

**Blocked by:** 01 (Create and view Products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/incomes` answers 201 with the Movement in the format from the spec, with `type` `income`.
- [ ] The author is the User of the session, and the time is set by the server. An author or time in the body has no effect.
- [ ] The Balance in the Product list and in the single Product includes the Income immediately. It is calculated from Movements, not stored.
- [ ] Quantities are stored as integer thousandths (ADR-0001), and the API accepts and returns ordinary numbers.
- [ ] `kg`, `l` and `m` accept 0.001–1,000,000 with up to three decimal places. `pcs` and `ml` accept whole numbers 1–1,000,000. Anything else answers 400, tested at and just past each boundary.
- [ ] Decimals are exact: `1.005` is accepted and returned unchanged, and Incomes of 0.1 and 0.2 give a Balance of 0.3.
- [ ] The comment is optional, trimmed, and has at most 500 characters. A missing or empty comment is returned as `null`.
- [ ] An unknown or malformed Product id answers 404. A request without a valid session answers 401.
- [ ] The README describes the endpoint, the quantity rules and the errors.
