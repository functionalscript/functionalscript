## Development notes

**Status:** implemented

### Links

- Split out of the [property access](../README.md) page, whose text this page continues.
- A numeric key is the number's normalized spelling in [DataJS](../../datajs/README.md#normalized-form).

### What Is Refused

- A grouped literal key, valid JavaScript, is refused by design: `a[(0)]` and
  `a[("x")]`. Write the literal without the parentheses.
- The FunctionalScript (`.js`) output refuses to write `o["Infinity"]` from a
  number, as `o[1e400]` makes it, with `a number key no literal reads back`.
