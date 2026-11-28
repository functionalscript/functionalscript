## Find where a result depends on which objects are one

**Priority:** P1 — precedes precomputation
([#4111](https://github.com/functionalscript/functionalscript/pull/4111))
**Status:** wip — the audit is in progress

### Problem

Under the [value-identity proposal](../spec/todo/value-identity.md) a
program may not rely on two values of equal content being two objects, nor
on one value staying one. Code that does is correct on today's
interpreters by accident: an executor that shares equal values, as
precomputation does and a content-addressable VM must, changes its
answer.

Each time precomputation reached a new part of the compiler, one such
place broke, and each was found only because a check happened to fail:

- `fjs/ebnf`'s `reference`, a rule told apart by a function allocated for
  the purpose. Replaced by function groups.
- The analysis refusing one node object in two function bodies
  ([`scope-and-identity-free-nodes.md`](../fjs/edag/todo/scope-and-identity-free-nodes.md)).
- `fjs/edag/rust` finding a supplied binding by the first table entry
  holding its node.
- The writers hoisting a node into a `const` where it is one object, so the
  compiler compiled by itself writes other text than the compiler run from
  source.

Nobody has looked for the rest. A place of this kind in precomputed code
is a wrong answer with no failing check.

### What counts

A place that keys on, compares or searches by object identity: a map or
set with object keys (`types/ref_map`, `types/map`, `types/set`), `===`,
`!==` or `Object.is` on arrays, objects or functions, and `indexOf`,
`includes` or `findIndex` over them.

Not every one is a defect. Each is one of:

- **A cache.** Identity only decides whether work is repeated. Two equal
  values that are one object hit more often; two that are separate compute
  twice. The answer is the same either way. Harmless.
- **A decision.** Identity decides a result, a refusal or the text
  written. Sharing equal values, or not sharing them, changes what the
  program answers. This is the defect.
- **A contract.** The API's subject is identity itself, as `ref_map`'s is.
  Harmless in itself; what matters is what its callers do with it.

### Proposal

1. List every such place in authored `module.f.js` under `fjs/`, with its
   class and one line of why.
2. For each decision, either make it depend on content or on an explicit
   name, as the grammars were, or say why identity is the right subject
   there. One pull request per fix.
3. Keep the self-compilation check as the detector: it runs the compiled
   compiler against the source one, which is where these show.

### Findings

To be filled in by the audit.

### Tasks

- [ ] The list, by directory.
- [ ] A `todo/` or a fix for each decision found.
- [ ] Say in [`AGENTS.md`](../AGENTS.md) what new code owes: no decision by
      object identity.

### Related

- [`../spec/todo/value-identity.md`](../spec/todo/value-identity.md) — the
  rule.
- [`../fjs/edag/todo/precompute-closed-nodes.md`](../fjs/edag/todo/precompute-closed-nodes.md)
  — what makes these cases wrong answers.
