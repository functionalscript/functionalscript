## Compile the common FJS runtime through Code IR

**Priority:** P2
**Status:** wip — investigation and planning; no production migration yet

### Problem

The common [runtime](../js/runtime/README.md) and
[member bodies](../js/members/module.f.js) were introduced to avoid
reimplementing language behavior in every executor
([#2869](https://github.com/functionalscript/functionalscript/pull/2869),
[#3013](https://github.com/functionalscript/functionalscript/pull/3013)).
The [original L2 design](../../doc/sasha-gil/wasm/l2-design.md) intended
the WASM backend to compile that same source. In reaching the compiler
through WASM, L1 acquired overlapping implementations, including map,
reduce, concat and statics. The growing single L1 source also approaches
the website's per-file size limit. Splitting it by file size alone would
leave the semantic and linking problems intact.

Sasha prioritized reuse of the common runtime on 2026-12-18. The
responsibility name `semantics` is a candidate, not a directory move
or API decision. Consult Sergey, who led the common-runtime design;
preserve his single-source principle
([DESIGN.md §13](../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)).

### Proposal

Keep the existing bodies as the reference where they implement the
current FJS specification. Compile them through the existing EDAG to FAST
to IR path. Keep primitive capabilities, compiler recognition and
representation-dependent algorithms separate from executable language
operations. A native or builder-based implementation may be a measured
specialization of a shared body, not a second independent specification.
Do not change the language or IR core to make the first experiments pass.

### Tasks

- [ ] Inventory common runtime, typed members and L1 by operation:
      source of truth, callers, imports, native/primitive bindings,
      shared algorithms, missing behavior, physical representation
      assumptions and bootstrap dependencies. Link exact source and
      existing witnesses. Include the admitted member/static lists;
      distinguish absent bodies from missing compiler support.
- [ ] Try a small wrapper around an independently exported common body
      (array concat first; then a numeric predicate), resolving its actual FJS imports
      through the ordinary producer. Record the FAST, plain IR Module,
      checked signatures, imports, linked IR and WASM results. Compare
      direct execution, the existing executor and WASM on a pinned head.
      Do not copy the implementation into a fixture.
- [ ] Exercise an existing `map` or `reduce` body and its helper
      imports unchanged; then exercise `runtime.dot` with own-property
      shadowing and the optional-call/argument contract. Include callback
      arguments, empty inputs, missing versus explicit undefined, identity
      observations and failures. Run on release and debug heaps;
      preserve ownership and recovery. If refused, record the smallest
      witness, exact stage and whether it is a runtime capability,
      resolver, lowering, interface or linker limitation.
- [ ] Compare ordinary source-graph resolution and lowering, separate
      IR modules with checked interface bindings, and the current L1
      merge. Use the ordinary path if sufficient; justify any extraction
      of generic linker functionality in
      [composition boundaries](../ir/todo/composition-boundaries.md).
      Do not create a special source concatenator or a new plugin
      framework. Keep FJS-specific rooting, choice of providers and
      host brackets out of generic composition.
- [ ] Demonstrate a shared family of built-ins, including closures and
      constants as required by the real runtime. Preserve static
      function identity, initialization, call/ownership signatures and
      reachable imports. The first source reuse may be a resolved graph;
      separate compilation is a distinct claim and needs its own proof.
- [ ] Compare against existing L1 performance and code size using the
      same corpus, runtime, engine and input. In particular compare the
      immutable chunked map and IR builder variants. Keep a tested generic
      baseline; substitute a proven faster path only when measured.
- [ ] Migrate the compiler's dispatch incrementally, retiring duplicate
      bodies after equivalent behavior is demonstrated. Compile the
      common runtime with the full compiler through WASM and re-run the
      self-hosting acceptance procedure. Change paths and terminology last,
      with Sergey's input and Sasha's decision.

### Initial source inventory (2026-12-18; 2026-12-19 UTC)

Inspected main `2984f8486e` and the experimental
[#4747](https://github.com/functionalscript/functionalscript/pull/4747) stack
head `87b4d3d08f`. These are source observations, not claims of
execution on main. Pin both revisions for comparisons. The latter has
all 46 distinct admitted member names present by export name (42
`*Method` and the four older rows `at/every/filter/charCodeAt`); this
counts names, not receiver coverage, semantics, or successful lowering.
The common [member inventory](../js/members/module.f.js) has 58
receiver/name entries, of which five are actual bodies and 53 are
`todo`. The [common runtime](../js/runtime/module.f.js) adds the
`startsWith` and `codePointAt` bodies outside that typed inventory.
Thus the existing common bodies cover seven receiver/name entries;
the other L1 bodies cannot simply be deleted.

| Family | Common source / contract | L1 counterpart and next question |
| --- | --- | --- |
| Array concat | [immutable array body](../js/members/array/concat/module.f.js); one level, fresh identity | `concatMethod`, `flatOnce`, `buildArray`; generic first witness, builder specialization later |
| String concat | [string concat](../js/members/string/concat/module.f.js); ordered `String(item)` | `concatMethod`, `join`, `toString`; conversion order and failure |
| Array map | [chunked map](../js/members/array/map/module.f.js); no value imports, callback checked even on empty | `mapMethod`, `callbackOf`, `buildArray`; callbacks, array/element identity, nested chunk records, allocation and cost |
| Array reductions | [reduce and reduceRight](../js/members/array/reduce/module.f.js); one closure factory, rest arguments | `reduced`, `reduceMethod`, `reduceRightMethod`; missing initial vs explicit undefined, order and failure |
| String reads | `typedMembers.string_starts_with/string_code_point_at` in common runtime; [recognized intrinsics](../js/intrinsic/module.f.js) | `startsWithMethod/codePointAtMethod`; conversion before position, code units/surrogates, primitive boundary |
| Boolean / number predicates / SameValue | `runtime.Boolean`, `statics`' four Number predicates, `Object.is` | `toBoolean`, `numberIs*`, `objectIs`; require a strictly lower-level primitive path for negation, comparison, coercion (avoid self-recursion) |
| Enumerating / constructing objects | `Object.entries` primitive; shared `keys/values/fromEntries` | `objectEntries/Keys/Values/FromEntries`; key ordering, identity, duplicate keys, conversion and failure |
| Dispatch and iteration | `runtime.dot/static/in/tryFold/structEq` | `get/call/requireObjectCoercible`, per-name dispatch, `inOperator/tryFold`, helper lowering; not a one-to-one function replacement |
| Numerical functions and URI | `statics` (23 keys: 12 common bodies and 11 direct native bindings); `encodeURIComponent` imports existing encoder | `boundStatics` lists 20 keys; `encodeURIComponent/Math.fround/Math.round` absent from that map, not evidence of a complete static implementation |
| Other member names | `todo` in typed inventory or answered by existing native executor | Keep current L1 algorithms as bridge; decide the canonical body with the runtime/member owners, not by renaming the L1 file |
| Representation-dependent | No counterpart required in common language-operation table | `refMapRead/Write` depend on `address(key)`; value tags, `as*`, builders, native numeric/heap/host providers: distinct representation/primitive contracts |

In particular, `Math.log2` is not a mechanical substitution: common
`numberLog2` uses a Dekker high-part split and an accuracy proof documented
as two ULP; L1 uses fdlibm's truncated high 21 bits and Node-26 bit-exact
profile. The shared polynomial is not a proof of identical rounding.
Keep both contracts visible and select a single numerical kernel/profile
only after comparison and decision. See [common source at the pinned revision](https://github.com/functionalscript/functionalscript/blob/2984f8486ef26cf52a3959b5406b85c2bbd07299/fjs/js/runtime/module.f.js#L262-L328)
and [L1 at the stack head](https://github.com/functionalscript/functionalscript/blob/87b4d3d08fb42e94d5523816d18bf7ecd59b7138/fjs/wasm/runtime/l1/module.f.js#L1309-L1432).

**Dispatch is a separate architectural obligation.** The common `dot`
first checks enumerable own property presence even for undefined, then
the member table. A body is receiver -> absent or callable before
arguments exist. L1 uses `<name>Method(receiver, args)` and the lowerer
currently special-cases optional member calls only for its original four
`methods`; the other names' guarded call path reads `get`, which has no
prototype lookup. The limitation was explicitly deferred in
[#4742](https://github.com/functionalscript/functionalscript/pull/4742)
("Not here"). Verify e.g. `[1].map?.(f)`, a receiver with an own
`undefined` member and missing/wrong callable receiver, and argument
evaluation order. The goal is shared two-stage resolution, not a growing
per-name optional-call table. This is an inspection finding and witness
proposal, not a newly executed regression or an instruction to alter
Claude's stack.

### First unchanged-source witness

Prefer direct `array/concat` as W0 because its body is independently
exported, has no value imports and uses a short loop. A minimal wrapper
placed in `fjs/ir/from_fast/` (experimental, not yet a committed fixture):

```js
import { concat } from '../../js/members/array/concat/module.f.js'

/** @param {readonly unknown[]} xs */
export const main = xs => {
    const r = concat(xs, undefined, [7])
    return r !== xs && r.length === xs.length + 2
        && r[Number(xs.length)] === undefined
        && r[Number(xs.length + 1)] === 7
}
```

Run the existing [compiler driver](../../doc/sasha-gil/ir/compiler-wasm.mjs)
on a pinned checkout with the current L1 baseline, e.g. a boolean result for
`[[1,2],true]` and `[[],true]`. Do not copy concat into a proof.
The existing driver uses `resolve(path)` -> `toFast` -> `lowerMade` ->
`lifetime` -> `check` -> `emit` -> `loadProgram`. Instrument a scratch
run to record the plain module and reachable call graph too; prove the
body came from the common source, not a `concatMethod` dispatch.
Extend to W1 map (callback arguments and original receiver), W2 reductions
(rest arguments/direction), W3 common static predicate and W4 `dot`.
Existing [members fixtures](../ir/from_fast/members.f.js) are L1 comparison
cases, not already proofs of source reuse.

**Why start with ordinary resolution:** `resolve` in
[compiler/edag](../compiler/edag/module.f.js) substitutes imported source
nodes before FAST, preserving sharing and load anchors. The current L1
driver instead calls `sourceOf` on one fixed L1 file; `lower` recognizes
its unresolved L0/native/error/table specifiers explicitly. Adding an
ordinary FJS import to that unresolved file is not a demonstrated
capability. Resolving the whole L1 graph as an ordinary program is also
not automatically correct: its primitive/native views must remain
representation bindings, not ordinary source implementations.
W0 isolates existing source resolution from that bootstrap question.
After W0--W4, choose between source-level composition preserving the
primitive boundary and checked separately lowered IR providers. The
current `link(l1)(program)` requires compatible import lists and self
calls by prefixed name; it is not a generic interface-binding linker.
See [composition boundaries](../ir/todo/composition-boundaries.md).

**Actual exploratory evidence:** the four unchanged member source files
(array concat/map/reduce, string concat) were fetched at the pinned stack
head and executed directly on Node 24.24.0 in a scratch directory. Eight
checks passed: map callback index/original receiver/identity; empty map
callback check; first thrown callback; both fold directions; missing vs
explicit undefined seed; single-element fold identity; fresh concat and
one-level flattening/identity; string conversion. This is only a JS
control run, not the repo proof suite, Node-26 parity, EDAG resolution,
lowering, or WASM evidence. No code changes, new IR features or
production migration in this increment.

### Generated component checkpoint (W3)

Follow-up to #4772 (merged). First investigate the minimum checked binding
needed by a generated common-source component and a separate IR consumer.
Use the existing concat witness, ordinary FJS source resolution, and a
packed-argument adapter. Keep physical representation and runtime policy
unchanged. The earlier scratch W2 result established a separately checked
IR module with declared semantic imports; it did not establish linking.

Codex owns independent typed compatibility witnesses in #4777 (R6);
this checkpoint owns the generated-component case and the composition
proposal. No checker, core, production host, or compiler changes in
this design increment. Record failures before choosing a generic API.

### Acceptance

One semantic definition is used by the common-runtime executor and the IR path
for each migrated operation, or a substitution is explicitly justified.
A compiler refusal or "unsupported" exception does not count as implementing
a supported construct. Compare successful observations under the declared
identity, rendering and numerical profile; the
[language principles](../../spec/principles/README.md#failure-is-one-outcome)
already identify failures. Host payload, ownership and recovery contracts
are independent obligations. The generic path must terminate in primitive
capabilities, not recursively call itself via a lowering fallback.

No changes to the active compiler stack without coordination. Design and
witnesses can start in parallel; production migration follows the first
working compiler-through-WASM baseline and stabilization of the overlapping
PRs. No new language or representation feature is approved by this issue.

### Related

- [Common runtime](../js/todo/runtime.md) and
  [member migration](../js/todo/runtime-members.md) — existing work,
  not replaced by this issue.
- [Composition boundaries](../ir/todo/composition-boundaries.md) and
  [runtime composition](../ir/todo/runtime-composition.md) — generic
  linking and provider contracts.
- [Formal verification](../../doc/sasha-gil/ir/formal-verification.md) —
  generic baseline, refinement and a refusal inventory.
- [Current coordination](../../doc/sasha-gil/ir/after-step-7.md) —
  task order and ownership.
