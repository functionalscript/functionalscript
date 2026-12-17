## Generate panic probes for lazy operands

**Priority:** P4
**Status:** on-hold

### Problem

The generated operator corpus checks that `&&`, `||`, `??` and `?:` skip an
unselected operand. Its `unreached` expression throws when evaluated.
A panic probe could detect an unwanted evaluation even if a future operator
catches a language-level throw. The corpus currently groups several cases
in one Rust function. A Rust `#[should_panic]` attribute applies to the
entire test function. [Corpus](../README.md) · [Printer](../rust/module.f.js)

### Proposal

If the value-based tests need this extra check, generate individual test
functions for these probes. A skipped thunk should allow the test to return
normally. The same thunk in the selected position should panic with a known
message. Generate both cases against the concrete `Any` API.

### Tasks

- [ ] Give the generator a callable panic helper with a distinct message.
- [ ] Generate paired selected and skipped cases for each lazy operator.
      Use `#[should_panic(expected = "...")]` on the selected case.
- [ ] Regenerate and check the corpus and run its Rust tests.

### Related

- [Corpus as conformance vectors](./corpus-as-conformance-vectors.md)
