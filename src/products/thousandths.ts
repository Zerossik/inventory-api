// Quantities and Balances are integer thousandths inside the application and ordinary numbers in the API (ADR-0001).

/** Converts a number from the API to thousandths, or returns undefined if it has more than three decimal places. */
export function toThousandths(value: number): number | undefined {
  // The multiplication can have a floating-point error: 1.005 * 1000 is 1004.9999999999999.
  const thousandths = Math.round(value * 1000);
  // Division gives the number nearest to the exact decimal, which is also how JSON is parsed, so this check is exact.
  return thousandths / 1000 === value ? thousandths : undefined;
}

/** Converts thousandths to a number for the API. */
export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}
