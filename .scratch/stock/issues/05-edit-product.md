# 05: Edit a Product

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User corrects the name, SKU or Unit of a Product without losing its history. The Unit is fixed once the Product has Movements, so recorded quantities keep their meaning.

**Blocked by:** 02 (Record an Income)

**Status:** ready-for-agent

- [ ] `PATCH /products/:id` answers 200 with the updated Product and changes only the fields in the body.
- [ ] A body with none of `name`, `sku` and `unit` answers 400. The fields follow the same rules as at creation.
- [ ] The name and SKU can change when the Product has Movements. Its Balance and Movements stay the same.
- [ ] An SKU used by another Product answers 409 in any letter case. Sending the Product's own SKU, in any letter case, succeeds.
- [ ] The Unit can change while the Product has no Movements. After the first Movement, a different Unit answers 409, and no field of that request is changed.
- [ ] Sending the current Unit succeeds even when the Product has Movements.
- [ ] The check for Movements and the change are in one transaction.
- [ ] An unknown or malformed id answers 404. A request without a valid session answers 401.
- [ ] If ticket 06 is already done: a test shows that the name and SKU of an Archived Product can change.
- [ ] The README describes the endpoint and its errors.
