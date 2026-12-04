## Find where a result depends on which objects are one

**Priority:** P1 — precedes precomputation
([#4111](https://github.com/functionalscript/functionalscript/pull/4111))
**Status:** wip — the audit is done; the fixes are not started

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

The audit covered all 432 authored `module.f.js` under `fjs/`, in six
parts, at `334fa666`. It was driven by search: every `===`, `!==`,
`Object.is`, `indexOf`, `includes`, `find*` and every use of
`types/ref_map`, `types/map`, `types/set`, `assoc` and `dedup` was
collected, comparisons of primitives dropped, and the code around the rest
read. About a quarter of the modules were read whole. Identity reached
through a helper the search did not name would be missed, so the counts are
a lower bound, and a line number is where to start reading, not a pin.

Each decision is marked by how it fails:

- **shares** — the answer changes when two equal values are one object.
  This is what precomputation and a content-addressable VM do.
- **splits** — the answer changes only when one object is two. Whether an
  executor may ever do that is open in the value-identity proposal.
- **text** — the meaning holds and the text written differs.

#### 1. Bindings and targets are told apart by allocation

*shares.* The largest by far, and the old `reference` at the centre of the
compiler. [`fjs/js/ast/types.ts`](../fjs/js/ast/types.ts) declares

```ts
/** Identity is object identity; the index only supplies deterministic presentation. */
export type BindingId = { readonly index: number }
```

and the passes make different bindings with equal content on purpose:
`const binding = () => ({ index: 0 })` (`fjs/js/ast/returns`),
`sourceBinding(0)` for every `for…of` item (`fjs/compiler/parser`),
`id = () => ({ index: 0 })` with "equal presentation indices deliberately
retain distinct identities" (`fjs/edag/from_fast/control_flow`),
`({ ...binding })` to make an entry parameter another binding than the
iteration value (`fjs/edag/to_fast`). `LoopTarget` and `FunctionTarget`
are built the same way. An executor that shares equal values makes them
one binding, and a nullary `() => ({ index: 0 })` is the first thing
precomputation folds.

Where it is relied on, by sites found:

| Where | Sites | What identity decides |
| --- | --- | --- |
| `fjs/js/ast` (17 modules) | about 177 | scopes, captures, loops, memo cells, names written |
| `fjs/edag/to_fast`, `from_fast` | about 110 | scope maps, peers, self calls, anchors, loop helpers |
| `fjs/ir/from_fast` | 22 | what a `ref` lowers to, exports, static captures |
| `fjs/rust/serializer` | 9 groups | local names, move or clone, statics, group members |
| `fjs/compiler/parser`, `scope`, `groups` | 9 | declaring scope, captures passed outward, function groups, four refusals |
| `fjs/compiler/graph` | 3 | labels and arrows drawn |

A wrong answer here is silent: `meaning` in `fjs/ir/from_fast` returns the
first table entry for every reference of that content, so an operand reads
another local.

**Direction.** Make a binding's content its identity: an index unique
within the module, from a supply threaded through the passes, or a key of
kind, owner and index, and compare that. One change to the contract in
`fjs/js/ast/types.ts` and its producers, not a fix per site.

#### 2. A grammar rule keyed by the object it is

*shares*, for a rule written as an array or an object.
[`fjs/ebnf/data`](../fjs/ebnf/data/module.f.js) names rules through a map
keyed by the rule, and [`fjs/ebnf/ll1`](../fjs/ebnf/ll1/module.f.js)
attaches a parser action by `mapGet(names, rule)`. A rule that is a
function has one identity under the function-group rule. Two equal
sequences with different actions do not: shared, the grammar is refused as
`a rule mapped twice`, or with one action given, it runs at both places.
`fjs/website/demo/railroad` reads the same map.

**Direction.** Take a function as a mapping's key and refuse anything
else, or key mappings by an explicit name. Key data rules by content, so
generated names are the same on every executor.

#### 3. A node of an EDAG keyed by the object it is

*shares, text.* Partly known.
[`analysis`](../fjs/edag/analysis/module.f.js),
[`sharing`](../fjs/edag/sharing/module.f.js) and
[`demand`](../fjs/edag/demand/module.f.js) count and order nodes by
identity; `fjs/edag/from_fast` dedupes frame slots by it and indexes with
the result, `reads[-1]` on a miss; `fjs/edag/to_fast/source` refuses
`a frame slot that repeats another` where two captured operands are one
entry; `fjs/compiler/edag` compares nodes to decide whether an export is
repeated and which file a refused node came from; `fjs/compiler/rust/runtime`
matches built-in functions by node, with a refusal for `a function two
built-ins name`; `fjs/nanvm/rust` writes a `let` for a corpus node found by
identity, where the corpus encodes "the same value" as one object and
"an equal value" as two.

**Direction.** For a node that mints identity, "one node, evaluated once"
is the EDAG's own subject, and identity within a scope stays; what must go
is every refusal and every index that follows from it
([`scope-and-identity-free-nodes.md`](../fjs/edag/todo/scope-and-identity-free-nodes.md)).
For a node that mints nothing, decide sharing from content. Where a caller
means a particular node, the linker's export, a built-in, a corpus
constant, name it or give its position.

#### 4. A writer's text follows which values are one

*text.* [`fjs/media/datajs/serializer`](../fjs/media/datajs/serializer/module.f.js)
hoists a container into a `const` where it is reached twice by reference:
`[[1],[1]]` of two arrays and `const p=[1]; [p,p]` are two texts.
`fjs/js/ast/serializer` numbers names and labels by `indexOf` in a list
deduplicated by identity. This is why the compiler compiled by itself
writes other text than the compiler run from source.

**The DataJS writer is not at fault.** The format's contract is that a
document denotes the input graph, "the same values, with the same sharing",
and that a value reachable more than once must be a `const`
([DataJS, serialization](../spec/datajs/README.md#serialization)). Hoisting
by identity is that contract, and hoisting by content would merge the two
children of `[[1],[1]]` and change the graph on a round trip. What follows
from value identity is on the other side: which values of a program are one
is the executor's to choose, so the DataJS text of a computed value is one
executor's answer and not a canonical form of the value. A check that
compares two such texts compares the executors' sharing.

**Direction.** Nothing in the DataJS writer. A caller that needs one text
for one value on every executor, the self-compilation check among them,
compares content, or writes a form without sharing, as the JSON entry
points do. The AST serializer's names follow from 1.

#### 5. A schema tracked by the function it is

*shares.* [`fjs/rtti/data`](../fjs/rtti/data/module.f.js) converts a
schema to a grammar and tracks recursive schemas, thunks, by identity in
three lists: which become named rules, which are on the stack, which are
done. Two equal recursive schemas as one function are one rule where they
were two, so the same schema converts to different `Data` on different
executors. `fjs/rtti/schema-demo` labels a schema and recognises `unknown`
the same way.

**Direction.** A self-referential thunk has no other handle than itself,
so either the canonical form is stated per executor, or rules equal up to
renaming are merged after the fixpoint. `unknown` is recognised by its tag.

#### 6. A record allocated to be distinct

*shares.* [`fjs/effects/node/virtual`](../fjs/effects/node/virtual/module.f.js)
tells servers apart by a record made for the purpose, and says so: "two
calls with the same listener must still be two servers". Shared, the
second `listen` answers `ERR_SERVER_ALREADY_LISTEN`.

**Direction.** An id from a counter in the state, as file handles have.

#### 7. "The object I gave came back" as a signal

*splits* only. A function says "nothing changed" or "I did not answer" by
returning its argument, and the caller compares: `fjs/common/monoid`
(`moved === walk`, the loop's end), `fjs/ir/records` (a fixpoint),
`fjs/git/store` (which side answered), `fjs/js/ast/prepare/one_pass`,
`fjs/edag/from_fast` (`memoized !== block`, a throw),
`fjs/types/sorted_set`. Beside them, tables joined back to the nodes they
were computed from by identity: `fjs/js/ast/prepare`'s flows,
`fjs/rust/serializer`'s `ready`, `containers` and `staticFunctions`, where
a miss is a throw, an `undefined` or silently other text.

**Direction.** An explicit answer, `null` or a flag, and a position where
a table is joined. None of these fails under sharing.

#### Not defects

- **Contracts.** `types/ref_map`, `types/map` and `types/set` key objects
  by reference, and a map iterates in order of first insertion, so for
  object keys its size and order follow identity too. `includes`, `dedup`,
  `assoc`, `strictEqual`, `sameItems` compare by `===`. `structEq` and
  `structurallySame` take identity as a shortcut and decide a function
  leaf by it, as the proposal says. The interpreters' `===`, `Object.is`
  and `refMap` bodies, `assertEq`, `fjs/wasm/runtime/l0`'s `same`, and the
  demos whose subject is sharing (`website/demo/graph`, `demo/versions`,
  `nanvm/corpus`'s `withAliasing`, `media/datajs/vectors`) are of this
  kind.
- **Caches.** About 90 sites: visited sets, memos, and "unchanged, so keep
  the old object". The answer is the same on a hit or a miss.
- **No site found** in `fjs/ci`, `cas`, `crypto`, `dev`, `emergent_testing`,
  `text`, `fsm`, `protocol`, `mcp`, `web`, `zlib`, `sul`, `path`, `deps`,
  `basen`, `asn.1`, `cli`, the tokenizer, `fjs/compiler/source`, the
  transpiler, most of `fjs/ir` (names are strings there) and most of
  `fjs/types` and `fjs/media`.

#### Open

1. **May one object become two?** Section 7 and the split side of the
   others fail only then. If an alias never splits within a run, they are
   harmless and the list is sections 1 to 6.
2. **What the self-compilation check compares.** DataJS records sharing
   by contract (section 4), so the texts of two executors may differ for
   equal content. Whether the check compares content, or the compiler's
   own sharing is made the same by construction, is to decide.
3. **The interpreters' caches and function groups.** `fjs/edag/host/memo` and
   `amnesia` cache a node's value per invocation. A miss gives equal
   content, but for a function of a group the rule promises one identity,
   so a miss there may be a wrong answer and not only a cost.
4. **Not verified.** The reports reasoned from the code and ran nothing.
   The definitions quoted in sections 1, 2, 4, 5, 6 and 7 were checked
   against the source; the per-site consequences were not.

### Tasks

- [x] The list, by cause.
- [ ] The task owner's answers to the open questions 1 and 2.
- [ ] Section 1: a proposal for a binding whose content is its identity,
      then the change, before precomputation.
- [ ] Sections 2, 5 and 6: a fix each.
- [ ] Section 3: what `scope-and-identity-free-nodes.md` leaves, and the
      named or positional lookups.
- [ ] Section 7, once question 1 is answered.
- [ ] Say in [`AGENTS.md`](../AGENTS.md) what new code owes: no decision by
      object identity.

### Related

- [`../spec/todo/value-identity.md`](../spec/todo/value-identity.md) — the
  rule.
- [#4111](https://github.com/functionalscript/functionalscript/pull/4111)
  — precomputation, which makes these cases wrong answers.
