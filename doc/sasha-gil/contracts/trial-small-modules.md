# Contracts on three small modules

Trial of 2026-12-27, on main `d026c8e0`. The format is in
[format.md](./format.md).

## What was checked

- Contracts on 18 functions: 12 in `fjs/types/bigint`, 3 in
  `fjs/types/sorted_list`, 3 in `fjs/types/range_map`.
- Enumerated inputs: up to 16,562 combinations per function. All 18 hold
  after the fix of `bigint` below; together about a second.
- With contracts in force, 6,947 proofs pass in ten directories: `types`,
  `text`, `fsm`, `crypto`, `asn.1`, `ebnf`, `media`, `basen`, `cas`,
  `nanvm`. The others, `ir` and `compiler` among them, were not run so.
- Cost: the proofs of `fjs/types` take 4.7 s instead of 3.6 s.
- `tsc` accepts every spec as a typed constant.

## What was found

1. **`fjs/types/bigint`: a bug.** `partialFactorial(a)(a)` answered `a`
   instead of 1. So `factorial(0n)` was `0n`, `combination(3n)` was `3n`,
   and `combination(2n, 0n)` divided by zero. Found by the spec
   `r === b * factorial(b - 1n)` on the smallest inputs. Fixed on `main` by
   [#5062](https://github.com/functionalscript/functionalscript/pull/5062).
2. **`fjs/types/range_map`: a precondition nobody wrote down.** `merge` is
   right only when a union with `def` changes no value. Without that
   `@requires`, 540 combinations give a wrong answer, for example with
   `union = a | b` and `def = 1`. Not changed.
3. **`fjs/types/sorted_set`.** `has(cmp)(null)([])` answers `true`, because
   `find` answers `null` for "not found" too. Found by reading while
   writing specs, not by a contract. Not fixed.

## Mutations

24 one-line errors put into the three modules. The existing proofs and the
contracts on enumerated inputs caught the same 22; the other two change no
behaviour. So on these modules the proofs were already dense, and what the
contracts added was findings 1 and 2: cases nobody had thought to test.
