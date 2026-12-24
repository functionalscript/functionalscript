## Compile the common FJS runtime through Code IR

**Priority:** P2
**Status:** wip — W6 independent lowering dependency environment; no production migration yet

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
| Numerical functions and URI | `statics` (23 keys: 12 common bodies and 11 direct native bindings); `encodeURIComponent` imports existing encoder | `boundStatics` lists 23 keys; `mathRound`, `mathFround` and `encodeUriComponent` are L1 ports of the common bodies (same answers, the encoder's throw text copied), a second copy until this reuse retires them |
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

Follow-up to #4772. Codex owns independent typed compatibility witnesses in
[#4777](https://github.com/functionalscript/functionalscript/pull/4777) (R6);
this checkpoint owns the generated-component case and composition proposal.
The W3 numbering here is for composition, not the earlier source-witness
list. These are scratch experiments, not a new linker API.

**W0–W2 evidence.** On `5b97732d39`, ordinary source resolution and FAST
lowering compiled the unchanged common array concat to linked WASM.
The stronger W0 witness compared five inputs on each heap, including
element identity, one-level flattening, fresh zero-argument copy, undefined,
and nested objects. Direct export of the common function is refused
(`concat: a rest parameter is not in this slice`). A fixed-arity wrapper
`export const concatArgs = (self, args) => concat(self, ...args)` importing
the unchanged body compiled and ran as a linked program. The explicit
signature in the plain (no-L1) lowering mode is refused (`concatArgs: a
spread argument is not in this slice`). Returning the raw module before
the existing L1 link instead exposes a different refusal from `checkPlain`:
`concatArgs: no function l1.toIterable`. The raw module calls future
`self.l1.*` functions rather than declaring dependencies.

**W3 experimental method.** Repeat on both `5b97732d39` and
`dfa71fb0fa255512f36dd6d1020169f0a67fcfad`. In a scratch copy of
`from_fast/module.f.js`, return `ok({ module: m, made: everything })`
immediately before program linking, retaining the L1-aware lowering
environment. Resolve the wrapper as an ordinary FJS module, then lower;
rewrite the raw `self.l1.*` call targets to a declared function-only
`Semantics` interface. Its required operations are exactly
`toIterable` and `lessThan`, with signatures from the real L1 exports.
The shared source body is unchanged, and no new compiler rule was added.

The independently written IR consumer imports the generated
`Members.concatArgs` with its actual two-any contract, calls it in its
`main(xs, args)`, and exports only `main`. Each of consumer, generated
component and L1 passes `checkPlain`, `lifetime` and `check` separately.
A scratch export of the existing private `merged` operation implements
two bindings. Validate the required exports and function signatures
before redirecting calls, and merge shared imports only when their
declared interfaces are exactly equal, assuming the same explicitly
selected runtime provider. The model deliberately refuses providers with
own nominal definitions, interface constants or types, and self-dependency.
It compares `sameShape` **and** the exact signature fields (including
marks and parameter names). This is a conservative experiment, not a
decision that names must match or that exact equality is the final rule.

```js
// Scratch, only after validation. p = provider, c = consumer.
const result = merged({
    prefix: k => name + '.' + k,
    redirect: (m, k, use) => m === name && use === 'call'
        && required.functions.some(([n]) => n === k),
    roots: [],
})(p, c)
```

Union the remaining shared interfaces, then check the resulting module.
Bind Members first, Semantics second. The joined plain module has 10
functions, one constant, and one export: `main`. It includes
`Members.concatArgs` and no `concatMethod`. Its remaining imports are
Any, String, BigInt, Containers, Functions, Native and Arrays. After
`literals` and the existing `linkAlone` runtime policy, run lifetime,
check, emit, validate, instantiate and initialize via the contract host.

| Main revision | Release bytes | Debug bytes | Actual returned arrays vs JS |
| --- | ---: | ---: | --- |
| `5b97732d39` | 81,265 | 102,765 | 5/5 on each heap |
| `dfa71fb0fa` | 79,309 | 98,210 | 5/5 on each heap |

Inputs: empty, mixed scalar/array/null/undefined, nested arrays/records,
repeated objects, and Infinity/-0/BigInt/long string. A second consumer
on `dfa71fb0fa` adds `packed(pair)`, with an array parameter and two
`Containers.item` reads; it passes the same five cases on both heaps,
including equality relationships among returned object elements
(80,058 / 99,267 bytes). The initial comparison across two independent
`host.own` admissions failed when testing identity shared between the
arguments. This is expected under
[host-contract R1](../../doc/sasha-gil/ir/host-contract.md): each admission
copies containers with a per-pass memo, not cross-pass identity. Admitting
the pair in one pass tests the intended identity contract.

Four separately checked consumer/provider pairs are **refused at the
experimental binding**, before pruning: owned/borrowed mismatch, a
different failure mark, an absent *unused* required export, and an
existing but non-exported function. This is not a general compatibility
test suite and does not duplicate R6.

**Initialization is not reachability.** A second scratch witness on
`dfa71fb0fa` has a provider exporting `answer() = 7`, with a constant
`mustInit` of type `u(31)` whose value calls its own `initRequired()`.
That function has result `u(31)` and body `trap('provider initialization')`.
The provider and consumer check separately. Emitted provider `init()`
traps. Linking the consumer's `P.answer()` through `merged` with
`roots: []` discards both the constant and initializer function:
the linked module has no init export and `main()` returns 7. With
`roots: ['mustInit']` the linked init traps again. Thus reachability
pruning of provider internals alone is not semantics-preserving for
independently initialized modules. An explicit initialization contract
must precede pruning, including order, mandatory roots and initialization
failure. Existing specialized L1 linking has a narrower contract; this
witness does not claim a regression in its current callers.

**Proposal for W4 (decision still open).** Separate lowering's dependency
environment from final runtime linking. A generated module should declare
normal IR imports rather than hypothetical prefixed self calls. Keep
source-graph resolution as the default for FJS source composition, and
provide a checked IR binding only where independent generation or
substitution warrants it. Reuse the term renaming/reachability machinery
under a **binding plus initialization** contract, not as a bare generic
export of `merged`. Validate before pruning, and re-check after binding.
Keep rooting, host bracketing, provider selection and FJS-specific
optimization outside the generic binding. For the initial slice refuse
own nominal definitions and unsupported initialization ordering; never
silently merge two representations, execute an initializer out of order,
or erase an obligation.

R6's checkpoint reports a further negative case: even two equal
`Token.res` signatures (`sameShape = true`) can use independent
provider instances and accidentally close a different resource with the
same handle bits. The actual binding must therefore identify the selected
provider's **capability/representation domain**, not merely the nominal
type spelling, ABI name or signature. For static IR composition this
means resolving every related type/hook/function reference to the same
defining authority; separately emitted WASM needs a corresponding
instantiation-time provider binding guarantee. Shared memory, tables,
heap or ledger state may belong to one explicitly shared domain, but
equality of interface declarations does not establish that fact. The
scratch W3 example chooses one runtime provider set; it does not verify
arbitrary provider domains. Codex retains the independent R6 witnesses.

All W3 numbers are from Node 24.24.0 in partial pinned source closures,
not the prescribed Node 26 environment; no tsc, full proof coverage or
repo CI result is claimed for the scratch code. Only this Markdown
record is in the PR. Do not use the prototype as a production API.

### W5: common map as a separately generated component

The [W5 checkpoint](https://github.com/functionalscript/functionalscript/pull/4779#issuecomment-7863039911)
extends W3 on `dfa71fb0fa`: an adapter `mapArgs(xs, callback)` imports
the existing common [map](../js/members/array/map/module.f.js).
A handwritten consumer and generated member provider check independently
and are composed with the existing L1 and runtime providers. Required
L1 rows: `strictEquals`, `typeOf`, `get`, `lessThan`, `call`,
`toIterable`. No duplicate `mapMethod`. Five normal cases (including
empty, undefined/bigint/null, and 33 elements), shared object identity,
callback arguments/order, first thrown sentinel, and recovery/reuse of
the owned input passed on both heaps. WASM 89,867 / 111,079 bytes.
Same scratch-only restrictions as W3; the adapter's body was not copied.

### W6: dependency catalogue before component realization

At main `852a6536b3c2e0df10439e379ff82b4048b7110e`, inspection of
[lowerAvoiding](../ir/from_fast/module.f.js) finds exactly two reads of
`l1.functions` before linking: the helper/static availability lookup
(`helperBodies` / `helperCode`, which uses only signature information),
and preparation of `l1.*` self signatures for the local checker.
The function bodies are needed by `link(l1)`, not by these reads.
The existing `l1Whole` signature table in
[testlib](../ir/from_fast/testlib.f.js) already supplies declarations for
lowering L1 itself. It is a candidate source for the dependency
environment, not a complete verified external contract.

**Experiment.** On the previous pinned source closure `dfa71fb0fa`
(Node 24.24.0), use the W3 scratch exit immediately before runtime
linking. Supply only `{ functions: Object.entries(l1Whole) }` in place
of `runtime.l1` (deliberately incomplete as a Module, in scratch only).
Resolve each FJS fixture with its ordinary source imports; lower
*before reading or lowering the L1 implementation*. For separate checking,
rewrite the emitted hypothetical `self.l1.*` calls to ordinary imports
of the selected declared signatures. This is the W3 experiment's
post-lowering rewrite, not a chosen production lowering implementation.
All four resulting modules pass `checkPlain`, lifetime and `check`
before the provider implementation is read.

| Source | Functions / constants | L1 dependencies |
| --- | --- | --- |
| common concat adapter (W3) | 2 / 1 | toIterable, lessThan |
| common map adapter with dynamic callback (W5) | 1 / 0 | strictEquals, typeOf, get, lessThan, call, toIterable |
| common map with a local lifted callback | 2 / 0 | strictEquals, typeOf, get, toIterable |
| `x => [Math.log2, Math.log2(x)]` | 2 / 1 | mathLog2 |

Then lower the actual L1 source (110 exported functions for these
110 declarations on this pinned revision) and repeat the same raw
lowering with full provider bodies. All four raw IR modules are
structurally identical to those from signatures alone. All seven
distinct required rows also pass `sameShape` against the independently
lifetime-checked implementation.

**Important negative result:** for all seven rows the original
`l1Whole` signature does not mark `fails`, but the checked provider
function has `fails: true`. A successful check against the naive
declaration is therefore not evidence of safe provider substitution.
Repeat the independent checks using `fails: true` on those imports:
all four pass. This is evidence for these cases only, not permission
to blanket-mark every operation or ignore ABI/effect compatibility.
Use the W4 binding requirements for full declared effects and marks;
derive or explicitly specify them, and validate against the actual
provider. Distinguish shape-only type inference from the complete
contract used at the module boundary.

No claim of conversion of arbitrary source import graphs, emission of a
component without its dependencies, or byte parity of the full compiler.
The new experiments are scratch results on the older pinned closure;
the current-main observation is source inspection only. No project
tsc, coverage or Node 26 run of this prototype.

#### Proposed next implementation slice (owner decision)

1. **Separate the declaration environment from the provider bodies.**
   Prefer a small explicit dependency catalogue of named IR function
   signatures and complete boundary marks. Do not introduce a second
   handwritten semantic implementation or require the whole L1 body
   during component creation. Keep the ordinary resolver for FJS
   imports. A first slice may use the existing catalogue with separately
   reviewed effect declarations; do not freeze all its current private
   names as a public API.
2. **Produce a normal IR Module at the boundary.** Introduce a separate
   entry point provisionally called `lowerComponent`; leave existing
   `lower` / `lowerMade` default behavior untouched initially.
   The output must carry ordinary declared imports, not unresolved
   `self.l1.*` names. Whether to retain an internal lowering namespace
   and translate at the boundary or emit imported calls directly is an
   implementation choice to compare. Refuse absent or incompatible
   dependencies explicitly. Check the independent module; make the
   intended handling of declared failures explicit.
3. **Bind only when a realization is requested.** Reuse W4 plan and
   static merge evidence. Retain explicit initialization obligations,
   type/provider identity and target layout rules (R6–R8, #4780, #4784,
   #4790). Keep runtime provider selection, rooting, brackets and
   optimization in FJS-specific final realization. Preserve D1
   default/opt-in and existing fallback diagnostics. Existing callers
   and compiler-through-WASM remain on the existing path until parity
   and review establish otherwise.

First implementation acceptance: independently lower/check concat and
map using declaration-only input; compare against actual selected
provider contracts before realization; refuse missing, ownership and
failure-mark mismatches; re-run W3/W5 behavior on both heaps and all
affected existing proofs. Then test static helper/closure/constant
behavior. Add no general linker, new IR representation, or L1 rename
as a prerequisite. Coordinate with Claude before editing
`from_fast` production code; his bootstrap track remains independent.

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
