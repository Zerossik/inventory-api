# Inventory

The stock of a small shop and the people who work with it in the shop's warehouse.

## Language

**User**:
A person who works with the shop's inventory and is known to the system by a unique email.
_Avoid_: Employee, account, worker

**Product**:
A kind of goods that the shop keeps in its warehouse.
_Avoid_: Item, good, article

**SKU**:
The shop's own code that identifies a Product. Letter case does not matter.
_Avoid_: Article, code, product number

**Unit**:
The measure in which the quantity of a Product is counted: piece, litre, millilitre, kilogram or metre. Each Product has exactly one.
_Avoid_: Measure, UOM

**Archived Product**:
A Product that the shop no longer keeps. Its Balance is zero, and its Movements remain.
_Avoid_: Deleted product, inactive product

**Movement**:
A permanent record that a quantity of one Product entered or left the warehouse, made by one User. It is either an Income or a Write-off.
_Avoid_: Transaction, operation

**Income**:
A Movement that adds a quantity of a Product to the warehouse. It is about goods, never about money.
_Avoid_: Receipt, delivery, arrival

**Write-off**:
A Movement that takes a quantity of a Product out of the warehouse for any reason, including a sale.
_Avoid_: Issue, expense, outcome

**Balance**:
The quantity of a Product that is in the warehouse now. It is never negative.
_Avoid_: Stock level, remainder
