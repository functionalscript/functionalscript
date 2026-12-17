## Share UTF-16 ranges in string storage

**Priority:** P4
**Status:** open

### Problem

Reading `'abc'[1]` allocates a one-unit string. The string built-ins
`slice`, `substring` and `at` copy the requested code units, and spreading
a string allocates a string for each code point. Runtime strings currently
point at their code units in a counted block, or read them from a static
descriptor.
[String storage](../src/vm/storage/string.rs)

### Proposal

Give the concrete string type a common operation for constructing a range
of an existing string. Start with the current copy as a baseline. Measure a
prototype that can retain its source and return an indexed view of its UTF-16
code units. A short range of a large allocation can keep that entire allocation
alive, so compare copying and sharing across different source and slice sizes.

Use the range operation for indexed reads, `at`, `charAt`, `slice`,
`substring`, the trim methods, the pieces from `split`, and each code point
from string iteration. One-unit strings may warrant a separate fast path.
Concatenation, padding and repetition still need to assemble their results.

### Tasks

- [ ] Route the relevant string operations through one range constructor.
      Cover empty ranges, ASCII and UTF-16 descriptors, and paired and unpaired
      surrogates. Preserve equality and ordering by code units. A future
      content hash must also agree for a view and its owned copy.
- [ ] Measure allocation, runtime and retained memory for long string spreads,
      repeated indexed reads and slice-heavy code such as a compiled parser.
      Record the commit and inputs used for the comparison.
- [ ] Use the measurements to choose which ranges to share and whether to
      apply a similar change to array storage.

### Related

- [Spread operations](./spread-operations.md)
- [Member functions](./member-functions.md)
- [Packed value layouts](./optimal-nanvm.md)
