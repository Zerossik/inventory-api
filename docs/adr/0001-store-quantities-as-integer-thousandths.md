# Store quantities as integer thousandths

Kilograms, litres and metres need fractions of up to three decimal places, and SQLite has no exact decimal type. We store every quantity as an integer number of thousandths of the Product's Unit (1.5 kg is `1500`, 1 piece is `1000`), so that a Balance summed from Movements is always exact. The API accepts and returns ordinary numbers (`1.5`) and converts them at its boundary.

## Considered Options

- **Floating-point column**: rejected because sums collect rounding errors, and a Write-off of the whole Balance could fail or leave a tiny remainder.
- **Whole numbers only**: rejected because the shop could not record 1.5 kg or 0.5 m.

## Consequences

Pieces and millilitres are stored in thousandths too, although the API accepts only whole numbers for them. One rule for all Units keeps the conversion in one place.
