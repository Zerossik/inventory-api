# 03: Record a Write-off

**Spec:** [Stock accounting](../spec.md)

**What to build:** A User records a Write-off of a Product, and its Balance falls by exactly that quantity. A Write-off larger than the Balance is rejected, so the Balance is never negative.

**Blocked by:** 02 (Record an Income)

**Status:** ready-for-agent

- [ ] `POST /products/:id/write-offs` answers 201 with the Movement, with `type` `write-off` and a positive `quantity`.
- [ ] The body, the limits, the author and the time follow the same rules as for an Income.
- [ ] The Balance falls immediately in the Product list and in the single Product.
- [ ] A Write-off larger than the Balance answers 409, records nothing, and states the available quantity in the message.
- [ ] A Write-off of the whole Balance succeeds and leaves exactly 0, also after several fractional Incomes.
- [ ] The Balance check and the write are in one transaction. When simultaneous Write-offs together exceed the Balance, only those that fit succeed.
- [ ] An unknown or malformed Product id answers 404. A request without a valid session answers 401.
- [ ] The README describes the endpoint and its errors, and explains that a mistake is corrected with an opposite Movement.
