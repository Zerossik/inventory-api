# 01: Create and view Products

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User creates a Product with a name, SKU and Unit, then sees it in the list of active Products and on its own. The Balance is 0, because Movements do not exist yet.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `POST /products` answers 201 with the Product in the format from the spec, with `isArchived` false and `balance` 0.
- [ ] The name and SKU are trimmed. The SKU is returned in uppercase, Cyrillic included.
- [ ] An SKU that is already used answers 409 in any letter case, Latin or Cyrillic. Two simultaneous requests with one SKU create one Product.
- [ ] Two Products can have the same name.
- [ ] A missing or invalid field answers 400. The limits of the name and SKU are tested at and just past each boundary, and only the five Units are accepted.
- [ ] `GET /products` answers 200 with `{ "items": [...] }`, sorted by name without regard to letter case (Cyrillic included), then by SKU. Without Products, `items` is empty.
- [ ] `GET /products/:id` answers 200 with the Product. An unknown or malformed id answers 404.
- [ ] Every endpoint of this ticket answers 401 without a valid session.
- [ ] The README describes the endpoints and their errors.
