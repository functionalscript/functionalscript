## Bun misrounds large hexadecimal, octal and binary numbers

**Priority:** P3
**Status:** blocked

### Problem

A numeric text that has a value above `2 ** 53` is rounded once, to the nearest
number. JavaScriptCore, and therefore `bun`, sums the digits of a `0x`, `0o` or
`0b` text in a double, from the last digit to the first, and rounds at each
step, so some of its answers are the wrong neighbor. `Number(text)`, `parseInt`
and the literals that the engine reads itself, such as those in `eval`, share
that sum (`parseIntOverflow`).

Measured on `bun` 1.5.0 against Node v26.15.1:

|text|Node (V8)|bun (JavaScriptCore)|
|---|---|---|
|`0x2fef107a27529ad0`|`3453997556048239000`|`3453997556048239600`|
|`0o246753000506247372503`|`3007665723068511700`|`3007665723068511000`|
|`0b110011110000000100000011010011010010001100001000100010100110`|`932262941916432500`|`932262941916432600`|

The compiler evaluates constants, so the wrong number reached the files that
`fjs compile` writes. [`fromString`](../../fjs/types/number/from_string/module.f.js)
works around it: it reads such a text as a bigint, which is exact, and rounds
once.

### Trigger

The engine fix, [oven-sh/WebKit#597](https://github.com/oven-sh/WebKit/pull/597),
or an equivalent one in upstream WebKit, ships in the `bun` version pinned in
[`fjs/ci/config/module.f.js`](../../fjs/ci/config/module.f.js).

Then `fromString` can be replaced by `Number(text)`. Keep its cases as proofs of
the callers.

### Related

- [oven-sh/bun#42112](https://github.com/oven-sh/bun/pull/42112) — the `bun`
  side of that fix, closed as stale without a merge.
- [oven-sh/bun#45290](https://github.com/oven-sh/bun/pull/45290) — merged; it
  fixes the literals that `bun`'s transpiler reads, not the engine.
- [bun-optional-chain-parentheses](./bun-optional-chain-parentheses.md) —
  another JavaScriptCore defect.
