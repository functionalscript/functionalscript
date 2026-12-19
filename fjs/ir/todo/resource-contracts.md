## Resource contracts beyond heap references

**Priority:** P3
**Status:** open

### Problem

The owned checker and lifetime pass operate on types and ownership,
not on a particular allocator. However, the common IR model exposes
`counts`, `slot` and `root` contracts, and its ownership traversal
is centered on sealed types and products. It is not yet established
which resource policies can be expressed without changing the core.

### Tasks

- [ ] Describe the existing copy, borrow, transfer, duplication and
      release capabilities, distinguishing linear resources from
      duplicable resources. Check the actual checker and lifetime
      behavior rather than inferring support from hook names.
- [x] Examine a non-heap resource and a sum containing a resource
      (such as an optional handle). Record what is accepted, refused
      or missing, including joins, loops and indirect calls.
- [ ] Separate storage transfer and root-table contracts from general
      ownership rules. Compare retaining specialized rules with
      expressing them through checked interfaces.
- [x] State obligations on normal and abnormal exits, including
      `fails`, `misuse`, abandoned owners and nested host calls.
      Compare recovery policies without changing the chosen no-Rust
      recount strategy.
- [ ] Propose only changes justified by the examples; retain existing
      ownership guarantees and avoid assuming arbitrary hook semantics
      are verified by the checker.

### Findings so far

[Optional linear handles](../../../doc/sasha-gil/ir/resource-r3.md) uses a
sealed carrier across joins, loops and indirect calls. General sums remain
restricted and a named match binding borrows the narrowed value.

[Independent IR examples](./independent-ir-examples.md#findings),
with proofs: finding 1 is resolved by `definingResource` in
`fjs/ir/wasm/proof.mjs`: a module can implement a linear type it defines.
Remaining findings include no resource in a sum or product (2) and a
`trap` while a linear value is owned being accepted and leaking it (3).

[External recovery](../../../doc/sasha-gil/ir/resource-r4.md) checks the
transfer boundary, reentry, poisoning and uncertain cleanup outcomes.
It leaves the production recovery policy open.

### Related

- [Shared stage facts](./shared-stage-facts.md): reuse ownership facts
  across stages rather than introducing another traversal.
- [No Rust](../../../doc/sasha-gil/ir/no-rust.md): current host boundary and recovery work.
- [Recover by exceptions](./recover-by-exceptions.md): existing
  alternative recovery experiment.
- [Independent IR examples](./independent-ir-examples.md): witnesses.
