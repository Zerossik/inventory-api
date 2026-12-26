# Stock accounting

Status: ready-for-agent

Terms are defined in `GLOSSARY.md`. Quantity storage follows ADR-0001.

## Problem Statement

The shop has no record of what is in its warehouse. A User cannot tell how much of a Product is left, how it got there, where it went, or who recorded the change. Nothing stops a User from writing off more than the warehouse holds.

## Solution

The API keeps the shop's Products. Goods enter the warehouse through an Income and leave it through a Write-off. Each Movement is permanent and names the User who recorded it. A User can see all Products with their current Balances, and the full Movement history of any Product. A Balance can never become negative. A Product that the shop no longer keeps is archived, so its history remains.

## User Stories

### Products

1. As a User, I want to create a Product with a name, SKU and Unit, so that I can record its Movements.
2. As a User, I want to choose the Unit from pieces, litres, millilitres, kilograms and metres, so that each Product is counted in a suitable way.
3. As a User, I want an SKU that is already used to be rejected in any letter case, so that one SKU never means two Products.
4. As a User, I want spaces around a name or SKU to be ignored, so that a typing slip does not create a different value.
5. As a User, I want Cyrillic letters in names and SKUs, so that I can use the shop's own codes.
6. As a User, I want two Products to be able to share a name, so that the SKU alone tells them apart.
7. As a User, I want a clear error when a field is missing or invalid, so that I can correct it.
8. As a User, I want to change the name or SKU of a Product at any time, so that I can correct mistakes without losing its history.
9. As a User, I want to change the Unit of a Product that has no Movements, so that I can correct a wrong choice early.
10. As a User, I want a change of Unit to be rejected once the Product has Movements, so that the recorded quantities keep their meaning.
11. As a User, I want to open one Product with its Balance, so that I can check it without loading the whole list.

### Balances

12. As a User, I want one list of all active Products with their Balances, so that I can see the current stock at once.
13. As a User, I want Products with a zero Balance in that list, so that I can see what has run out.
14. As a User, I want the list sorted by name, so that I can find a Product quickly.
15. As a User, I want the Balance to reflect every recorded Movement immediately, so that I can rely on it.

### Movements

16. As a User, I want to record an Income, so that the Balance grows by what arrived.
17. As a User, I want to record a Write-off, so that the Balance falls by what left.
18. As a User, I want a Write-off larger than the Balance to be rejected with the available quantity, so that I know how much I can write off.
19. As a User, I want to write off the whole Balance, so that it becomes exactly zero.
20. As a User, I want simultaneous Write-offs to never take the Balance below zero, so that the stock stays correct when several people work.
21. As a User, I want quantities with up to three decimal places for kilograms, litres and metres, so that I can record 1.5 kg.
22. As a User, I want fractions rejected for pieces and millilitres, so that half a piece is never recorded.
23. As a User, I want a zero, negative or too large quantity to be rejected, so that typing mistakes do not damage the stock.
24. As a User, I want to add an optional comment to a Movement, so that I can note its reason.
25. As a User, I want the server to record me as the author, so that nobody can record a Movement in another name.
26. As a User, I want the server to set the time of a Movement, so that the history shows when it was really recorded.
27. As a User, I want to correct a mistake with an opposite Movement, so that the history stays complete.

### History

28. As a User, I want the Movements of one Product from newest to oldest, so that I see the latest changes first.
29. As a User, I want each Movement to show its type, quantity, comment, time and author, so that I know what happened and who recorded it.
30. As a User, I want the history in pages, so that a long history loads quickly.
31. As a User, I want no repeated or missing Movements between pages when new ones are recorded, so that I can trust what I read.
32. As a User, I want the author shown even if that User is now inactive, so that the history stays complete.

### Archive

33. As a User, I want to archive a Product, so that it no longer clutters the main list.
34. As a User, I want archiving to be rejected while the Balance is not zero, so that goods never vanish from the records.
35. As a User, I want a separate list of Archived Products, so that I can find one again.
36. As a User, I want to open an Archived Product and its history, so that past Movements stay available.
37. As a User, I want to change the name or SKU of an Archived Product, so that I can free its SKU for another Product.
38. As a User, I want Movements of an Archived Product to be rejected, so that its Balance stays zero.
39. As a User, I want to return a Product from the archive, so that the shop can keep it again with its history.

### Access

40. As a shop owner, I want every stock endpoint to require a valid session, so that strangers cannot read or change the stock.
41. As a User, I want to use every stock endpoint without a special role, so that anyone in the warehouse can do the work.

## Implementation Decisions

### Modules

- A new feature module holds the Products and Movements: their routes, schemas, tables and tests. Its routes are mounted after the authentication check and add no check of their own.
- Request validation is extended to query parameters. An invalid parameter answers 400 in the existing error format.
- No new dependencies.
- The README documents the new endpoints.

### Data

- A **products** table: id, name, SKU (unique), Unit, archived flag, creation time.
- A **movements** table: id, Product, type (Income or Write-off), quantity, comment (nullable), author (User), creation time. It is indexed by Product.
- The SKU is trimmed and stored in uppercase, Cyrillic included. The unique index decides conflicts, as it does for User emails. An Archived Product keeps its SKU occupied.
- Quantities are stored as integer thousandths for every Unit (ADR-0001).
- The Balance is not stored. It is the sum of the Product's Movements, so it cannot disagree with the history.
- Movements are never updated or deleted. Products are never deleted.
- These actions check and write in one transaction: a Write-off and the Balance, any Movement and the archived flag, archiving and the Balance, a change of Unit and the absence of Movements.

### Limits

| Field | Rule |
| --- | --- |
| Name | 1–200 characters after trimming |
| SKU | 1–50 characters after trimming |
| Unit | `pcs`, `l`, `ml`, `kg` or `m` |
| Quantity, `pcs` and `ml` | Whole number, 1–1,000,000 |
| Quantity, `kg`, `l` and `m` | 0.001–1,000,000, up to three decimal places |
| Comment | Optional, up to 500 characters after trimming. An empty one is the same as none |

A valid decimal such as `1.005` must not be rejected or changed by floating-point error.

### API

| Request | Result |
| --- | --- |
| `POST /products` | 201 with the Product. Body: `name`, `sku`, `unit` |
| `GET /products` | 200 with active Products |
| `GET /products?archived=true` | 200 with only Archived Products |
| `GET /products/:id` | 200 with the Product, archived or not |
| `PATCH /products/:id` | 200 with the Product. Body: at least one of `name`, `sku`, `unit` |
| `POST /products/:id/archive` | 200 with the Product |
| `POST /products/:id/unarchive` | 200 with the Product |
| `POST /products/:id/incomes` | 201 with the Movement. Body: `quantity`, optional `comment` |
| `POST /products/:id/write-offs` | 201 with the Movement. Same body |
| `GET /products/:id/movements` | 200 with a page of Movements |

- A **Product** has `id`, `name`, `sku`, `unit`, `isArchived` and `balance`.
- A **Movement** has `id`, `type` (`income` or `write-off`), `quantity`, `comment` (or `null`), `createdAt` (ISO 8601, UTC) and `user` with `id` and `email`.
- `quantity` and `balance` are ordinary JSON numbers, for example `1.5`. A quantity is always positive; `type` gives the direction.
- The Product list answers `{ "items": [...] }`. It is sorted by name without regard to letter case, then by SKU. It has no pages.
- The history answers `{ "items": [...], "nextBefore": <id or null> }`, newest first by id. `limit` is 1–100, 50 by default. `before` returns only Movements with a lower id. `nextBefore` is `null` on the last page.
- Archiving an Archived Product, or unarchiving an active one, succeeds and changes nothing. So does sending the current Unit to a Product with Movements.

### Errors

| Status | Code | Reason |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | The body or a query parameter is invalid |
| 401 | `UNAUTHORIZED` | There is no valid session |
| 404 | `NOT_FOUND` | The Product does not exist, or the id is malformed |
| 409 | `CONFLICT` | The SKU is used; the Write-off exceeds the Balance; the Product is archived; archiving with a Balance above zero; changing the Unit of a Product with Movements |

The message of each 409 states its reason. For a Write-off, it includes the available quantity.

## Testing Decisions

- There is one seam: HTTP requests to the whole application with an in-memory database, through the existing test application helper. It already serves the registration, login and authentication tests.
- A good test sends requests as a logged-in User and checks only statuses and bodies. It does not read tables or call internal functions, so the storage can change without changing the tests. Direct database access is acceptable only to set up a state that the API cannot create, such as an inactive User.
- The tests cover:
  - each endpoint's success response and each row of the error table;
  - the limits, at and just past each boundary;
  - exact decimals: repeated fractional Incomes followed by a Write-off of the whole Balance give exactly zero;
  - simultaneous Write-offs that together exceed the Balance;
  - an SKU conflict in another letter case, in Latin and Cyrillic, including with an Archived Product;
  - history pages while new Movements are recorded between requests;
  - the author of a Movement when two Users record Movements, and when the author is inactive;
  - 401 without a session.

## Out of Scope

- Prices, costs and any money.
- Several warehouses.
- Documents with several Products.
- Roles and permissions, and restriction of registration.
- A fixed list of Write-off reasons.
- Search in the Product list, and pages for it.
- Protection against a request that is sent twice.
- A record of who changed a Product and when.
- Backdated Movements.
- The Balance after each Movement in the history.
- Conversion between Units.
- Deletion of Products or Movements.

## Further Notes

- Registration is open, so anyone who can reach the server can change the stock. The README warning about this still applies.
- A correction looks like any other Movement in the history. Only its comment can show that it is a correction.
- A Product with a wrong Unit and existing Movements is replaced: write off its Balance, change its SKU if the new Product needs it, archive it, and create a new one.
