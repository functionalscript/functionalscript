## A proof's shared fixtures live in a testlib, not in another proof

**Priority:** P4
**Status:** open

### Problem

A proof module is the unit the runner finds: a module that exports `proof`
([emergent testing](../emergent_testing/README.md)). Several of ours are a
second thing as well, a library that other proofs import. At `a9b9893`,
about a hundred proof files imported from another proof — a `proof.f.js`
beside them or in another directory — most of them under
[`fjs/edag/from_fast`](../edag/from_fast/README.md),
[`fjs/edag/to_fast`](../edag/to_fast/module.f.js) and
[`fjs/compiler/parser`](../compiler/parser/README.md).

`fjs/edag/from_fast` shows the shape. Its
[`proof.f.js`](../edag/from_fast/proof.f.js) defines the FAST builders its
cases use, and then exports them a second time under another name for
everyone else:

```js
// fjs/edag/from_fast: proof.f.js
export const _id = id
export const _ref = ref
export const _result = result
export const _target = target
export const _body = body
export const _calledFunction = calledFunction
export const _evaluate = evaluate
```

and the importers rename them back:

```js
// fjs/edag/from_fast/entry_returns: proof.f.js
import { _id as id, _ref as ref, _result as result, _target as target, _body as body, _calledFunction as calledFunction } from '../proof.f.js'
import { escape, failed, mixed, evaluate, failure, flat } from '../member_returns/proof.f.js'
```

[`member_returns`' proof](../edag/from_fast/member_returns/proof.f.js) is
the second library: `escape`, `failed`, `mixed`, `evaluate`, `failure` and
`flat` are the vocabulary of every `*_returns` proof beside it and of
proofs under `fjs/edag/to_fast` and `fjs/js/ast`, and
[`native_returns`](../edag/from_fast/native_returns/proof.f.js) and
[`lazy_returns`](../edag/from_fast/lazy_returns/proof.f.js) add a third
and a fourth. What it costs:

- **The fixtures have no address.** `evaluate` is exported by two of these
  proofs with two meanings, `_evaluate` from the first and `evaluate` from
  the second; a new proof finds which by reading its neighbours' imports.
- **The dependency runs between cases.** A change to how `member_returns`
  proves members is a change to a module that proofs in three directories
  import; nothing in the name `member_returns/proof.f.js` says so.
- **The `_` means the opposite of what it means elsewhere.** On a module
  such as `_hasReturn` in [`fjs/js/ast/memo/cells`](../js/ast/memo/cells/module.f.js),
  an underscore export is internal and exported for the proof. Here it is
  the public half of a proof.
- **What is copied is what was not exported.** The same builders are
  written again where importing a proof was one step too far:
  `ref` and `block` in
  [`control_flow`](../edag/from_fast/control_flow/module.f.js) and
  [`deferred_tail_calls`' fixtures](../edag/from_fast/deferred_tail_calls/fixtures.f.js),
  `ref` and `result` in
  [`differential.proof.f.js`](../edag/to_fast/join/differential.proof.f.js).

The tree already has the answer and a name for it: `testlib.f.js`, as in
[`fjs/ir`](../ir/testlib.f.js), [`fjs/git`](../git/testlib.f.js),
[`fjs/effects`](../effects/testlib.f.js) and
[`fjs/zlib`](../zlib/testlib.f.js) — a module of fixtures and helpers that
proofs import, with a proof of its own where it is FunctionalScript.

### Proposal

A proof exports `proof` and nothing a module outside it imports. What two
proofs share moves to the nearest `testlib.f.js` above both:

- `fjs/edag/from_fast/testlib.f.js` takes the builders (`id`, `ref`,
  `result`, `target`, `body`, `calledFunction`, the memo collectors) under
  their own names, and the `*_returns` vocabulary from `member_returns`,
  `native_returns` and `lazy_returns`. The two `evaluate`s get two names.
- The FAST builders among them — `ref`, `result`, `block` — are the
  constructors
  [the FAST vocabulary's helpers](../js/ast/todo/fast-vocabulary-helpers.md)
  proposes to export from `fjs/js/ast`; where that lands first, the testlib
  re-exports nothing and the proofs import them from there.
- `fjs/edag/to_fast`, `fjs/compiler/parser` and `fjs/js/ast` follow, a
  directory per pull request.

No case changes. The rule is one sentence for
[`fjs/AGENTS.md`](../AGENTS.md), beside what it says of proofs: a helper
two proofs need is a testlib's, not a proof's.

### Drawbacks

- A `testlib.f.js` is a `.f.js` module and owes a proof with full
  coverage, which a helper inside a proof does not. Every fixture is called
  by the proofs that import it, so the testlib's own proof is thin — the
  existing `testlib.proof.f.js` files show how thin — but it is a file.
- About a hundred importers change a line or two each. It is mechanical, and it is churn
  in directories that are being worked in.

### Tasks

- [ ] `fjs/edag/from_fast/testlib.f.js`; its proofs import it and export
      only `proof`.
- [ ] The same for `fjs/edag/to_fast`, `fjs/compiler/parser` and
      `fjs/js/ast`.
- [ ] The sentence in `fjs/AGENTS.md`.

### Related

- [The FAST vocabulary's helpers](../js/ast/todo/fast-vocabulary-helpers.md)
  — the constructors half of these fixtures are.
- [Implementation modules export no `proof`](./in-module-proof-exports.md)
  — the same boundary from the other side: a module that is also a proof.
