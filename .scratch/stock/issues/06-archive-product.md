# 06: Archive and unarchive a Product

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User archives a Product that the shop no longer keeps. It leaves the main list, but it and its history remain available, and the User can return it from the archive.

**Blocked by:** 03 (Record a Write-off)

**Status:** ready-for-agent

- [ ] `POST /products/:id/archive` answers 200 with the Product, with `isArchived` true. A Balance above zero answers 409 and changes nothing.
- [ ] `POST /products/:id/unarchive` answers 200 with the Product, with `isArchived` false. Movements can be recorded again, and the earlier ones remain.
- [ ] Archiving an Archived Product, or unarchiving an active one, answers 200 and changes nothing.
- [ ] `GET /products` contains only active Products. `GET /products?archived=true` contains only Archived Products, in the same format and order. An invalid `archived` value answers 400.
- [ ] `GET /products/:id` returns an Archived Product.
- [ ] An Income or Write-off of an Archived Product answers 409 and records nothing.
- [ ] The SKU of an Archived Product stays occupied: creating a Product with it answers 409.
- [ ] Archiving and its Balance check are in one transaction. So are recording a Movement and its check of the archive.
- [ ] An unknown or malformed id answers 404. A request without a valid session answers 401.
- [ ] If ticket 04 is already done: a test shows that the history of an Archived Product is available.
- [ ] If ticket 05 is already done: a test shows that the name and SKU of an Archived Product can change.
- [ ] The README describes the endpoints and their errors.
