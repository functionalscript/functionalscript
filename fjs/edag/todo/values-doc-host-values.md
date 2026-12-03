## Restate `fjs/edag`'s pages over host values

**Priority:** P3
**Status:** open

### Problem

The interpreters evaluate to [host values](../host/README.md), and
`EdagValue` is the form a value is written out in. Two pages still state
what the interpreters do in the written form, as they did when it was what
the interpreters held:

- [`../README.md`](../README.md) walks through the operations with
  results such as `['undefined']` and `['[]', items]`, and says a value
  "stays represented". Its links now reach the modules under `../host`,
  whose answers are the host's.
- [`../values.md`](../values.md) states the identity, failure and
  runtime-compilation contracts with `Result<EdagValue, EdagValue>` and
  `error(['undefined'])`. Its opening says which form is which; the
  sections below it do not.

Pages elsewhere that name a deleted module in prose (`fjs/js/runtime`,
`fjs/js/todo`, `spec/todo`) point at its host counterpart and may say
"represented" of a value that is now the host's.

### Tasks

- [ ] `../values.md`: the contracts over host values, with the written
      form as what `toEdag` answers.
- [ ] `../README.md`: the walk through the operations, its examples
      answered as the interpreters answer them.
- [ ] The prose around each link the deletion moved.
