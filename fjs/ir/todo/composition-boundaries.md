## Separate IR composition from runtime and target policy

**Priority:** P4
**Status:** wip — W4 executable code-table witness

### Problem

The IR data model includes WASM carriers, ABI names, instruction
interfaces and literal encodings. Some are legitimate low-level
representation choices; others bind a particular target or runtime.
The [linker](../from_fast/link/module.f.js) contains a reusable-looking
reachability and renaming operation (`merged`) alongside FJS-specific
linking, rooting and crossing. The current `Defines` model names one
defining interface, and `linkAny` refuses a program that already defines
a type. Independent runtime components may need more than that.

### Tasks

- [ ] Classify integer and float semantics, carrier widths, code
      values, literal construction, memory instructions and ABI
      bindings as semantic, representation or target obligations.
- [ ] Examine the generic linking operation and its assumptions:
      signature compatibility, names, initialization order, hook
      reachability and multiple defining interfaces. Distinguish
      actual checks from assumptions made by the FAST producer.
- [ ] Use two small independently authored IR components to identify
      a concrete composition limitation. Distinguish binding independently
      emitted WASM modules through their ABI from linking IR before emission;
      success at one boundary does not establish support at the other. Keep FJS-specific rooting,
      crossing and runtime selection outside any proposed generic
      operation.
- [ ] Propose a focused extraction or contract change only where
      the example warrants it. Defer a general backend abstraction
      until a second target experiment establishes requirements.

### Findings so far

[Independent IR examples](./independent-ir-examples.md#findings),
with proofs: the ABI checks only WASM types, not ownership (finding 4);
constants are silent before `init` and do not cross the ABI (5, 6);
`link` composes L1 only (7).

### W4 — checked composition plan (proposal, 2026-12-19)

W3 ([common runtime reuse](../../todo/reuse-common-runtime-in-ir.md))
established a narrow, statically merged generated component, including
the counterexample where reachability pruning loses mandatory
initialization. R6 [#4777](https://github.com/functionalscript/functionalscript/pull/4777)
establishes a separate-component counterexample: a matching carrier and
even the same nominal signature do not prove that two independently
instantiated providers share a resource ledger. R7 investigates
initialization separately. This proposal does not require a new IR
instruction, type representation, runtime or target abstraction.

#### Three distinct obligations

1. **Local checking:** apply the existing lifetime and IR checks to each
   independently authored or generated module. A local success says
   nothing about the provider ultimately chosen for an import.
2. **Plan checking:** resolve an explicit set of component instances and
   import bindings, compare checked signatures and type definitions in
   that resolved namespace, and account for initialization. Reject
   incomplete or incompatible bindings even if currently unreachable.
3. **Realization:** construct the actual target bindings or the static
   merged module from that checked plan. Layout, resource authorities
   and initialization must correspond to the checked bindings, not
   merely happen to have matching names. Check the realized IR again on
   the static path; on the separate-WASM path retain the exact instance
   and memory/table/layout correspondence. Only expose ready instances.

A candidate *input model*, not an agreed production API:

- Components: unique logical instance ID, checked IR (or untrusted IR
  to be checked), explicit map from each local import alias to the
  selected provider ID. Two instances of the same artifact need
  different IDs. A verified shared authority may be represented
  separately; do not equate all instances of matching artifacts.
- External providers: explicit trusted interface and binding adapter,
  selected by ID. An interface is a declaration of preconditions, not
  proof that arbitrary foreign code implements it. An adapter must
  realize the selected authority and representation; raw WASM exports
  cannot supply the missing ownership metadata.
- Initialization: explicit participating instances and proposed
  order/dependencies; not inferred from reachability of entry points.
- Result: a checked plan, carrying resolved bindings and obligations,
  or a refusal locating the incompatible consumer/import/member.
  Names such as `validatePlan`, `realizeStatic` and `realizeWasm` are
  illustrative only. Public APIs must not accept forged checked-module
  metadata as evidence of local validity.

A logical instance ID is enough for the conservative one-authority-per-
provider model. Shared authority across distinct providers requires
additional evidence. Do not derive it from carrier, nominal spelling,
ABI string, binary hash, or an arbitrary caller-asserted ID.

#### Compatibility and realization rules

- Resolve a nominal type through its declaring provider in the binding
  graph, including nominal types within products, sums and code
  signatures. Compare definition and representation requirements as
  well as the resolved authority. Local import aliases are not global
  identities: different aliases may genuinely refer to the same
  provider; the same alias may refer to two independent providers.
- Reuse `sameShape` on signatures in the resolved namespace. R6
  demonstrates that it already handles ownership mode and type shape.
  It is not a full ABI/effect check: also compare `fails` (including
  inferred failure of a checked function), `returns` (by parameter
  position, not name), `counts` and `root`. In particular, `returns`
  can change the emitted calling convention. Exact compatibility is a
  conservative first policy; any variance or adapter rule needs its
  own proof. Do not infer support for hook-bearing types or imported
  constants from the simple-resource probe.
- Ordinary `code` values need a code-table domain and a valid mapping
  from each component's indices to that domain. Shared table identity
  alone is insufficient: different active element segments must not
  overwrite one another. Memory-backed values similarly require their
  actual representation/memory obligations. These are realization
  requirements, not extra nominal names or an FJS-specific policy.
- Separate availability of an export from readiness of an initialized
  instance. Preserve mandatory initialization even if no result is
  selected from a component. For an initial restricted DAG, a complete
  explicitly selected topological order is a conservative proposal;
  it must cover each participating instance exactly once. Do not
  silently choose among observably different orders. R7 will inform
  cycle, failure, partial success and retry policy. In particular no
  implicit rollback, successful initialization, or retry is implied by
  constructing a binding graph.

#### Scratch validation

Pinned main: `dfa71fb0fa255512f36dd6d1020169f0a67fcfad`.
R6 witness source: `05bd0e02a46f40a138c152ae21095d5fba780ec6`.
Node 24.24.0, locally materialized source closure. The four original R6
proof groups (`compatible`, `premature`, `abandoned`, `wrongTable`)
passed independently. The scratch plan uses actual locally checked
IR and the repository's defining ledger; it does not alter the
production checker or linker.

| Plan case | Result |
| --- | --- |
| Borrow→borrow, same authority | Accepted; emitted WASM returns 1, open→peek→close once, live = 0 |
| Consume→consume, same authority | Same successful trace |
| Alias renamed, same authority | Same successful trace |
| Borrow→consume or consume→borrow | Both refused before binding |
| Distinct nominal owner, same carrier | Refused |
| Same nominal spelling, separate provider instances | Refused |
| Duplicate ID, missing initializer participant, reversed dependency, unbound import, unknown provider | Each refused |
| Code signature across distinct table domains | Refused |
| Provider's inferred failure incompatible with non-failing requirement | Refused |
| Required `returns` convention absent from implementation | Refused |

The first three rows actually instantiate WASM using the selected
provider IDs and check the resource trace; the negative rows check
plan refusal. The prototype trusts explicit external declarations,
rejects imported constants and internal hook/literal-dependent type
definitions, and compares simple type definitions exactly. It is not
a complete general IR graph checker or proof of soundness.

An additional executable WASM probe distinguishes type compatibility,
table identity and placement. Both modules pass lifetime/check and
`sameShape` on the exported/imported `get: () → code([], f64)`.
The provider's `good` returns 41 and `get` returns `codeOf('good')`;
the consumer has a `decoy` returning 99, `getDecoy` returns its code,
and `run` calls `call_ref(call('Provider', 'get', []), [])`.
Both modules have a hosted ABI so their code table and table base are
imported. Emit with the existing emitter and instantiate the provider
first. Supply table/base through its anchor ABI and the consumer's
provider ABI; no modification to emitted code or imports.

| Actual table wiring | Provider / decoy indices | `run()` |
| --- | --- | --- |
| Independent tables, bases 0 / 0 | 0 / 0 | 99 (wrong) |
| Shared table, bases 0 / 1 | 0 / 1 | 41 (correct) |
| Shared table, bases 0 / 0 | 0 / 0 | 99 (wrong; overwritten entry) |

This establishes the placement obligation even when signatures and
numeric indices look compatible. A mere shared-domain field does not
validate an allocation. The plan probe itself only checks the domain
label; the separate executable probe demonstrates why target
realization must additionally enforce valid nonoverlapping placement.

These are scratch results, not committed production changes or a full
repository test run. No prescribed Node 26, tsc or coverage result is
claimed. No unsupported general static linking or initialization
behavior is claimed.

#### R7 follow-up: a narrow static realization

R7 [#4782](https://github.com/functionalscript/functionalscript/pull/4782)
was independently re-run against its exact witness blob at
`c9c7b92353`: all eight groups passed on the above partial source
closure. It confirms not just mandatory roots, but distinct obligations
for instance identity, initialization ordering and ordinary public entry.
A guarded constant read is not an instance-wide readiness gate.
Replacing a failed instance can repeat externally visible effects; it
does not establish authorized recovery. A strict initialization read
cycle is not the same as recursive function imports.

An additional scratch realization deliberately restricts the input to
function-only scalar modules with explicit, acyclic dependencies, local
aliases already equal to bound instance IDs, one shared external trace
provider, and no defining interfaces. Before any instantiation/side
effect, independently check each module, compare the simple bound
function signatures and validate a complete explicit order (root last).
For the static path, apply the existing `merged` in *reverse* order,
prefixing by instance ID and rooting **all** provider constants, even
when unused. Confirm the resulting constants are in the requested
order; check the final IR and emit WASM. The separate-instance oracle
binds exactly the selected provider objects.

A test-only gate keeps ordinary entry unavailable until the complete
schedule succeeds, stops on the first failure, and forbids repeated
initialization. This gate is **not** the existing production host and
does not implement cleanup/recovery. Internal calls to ready
dependencies are possible before the entire graph is ready.

| Graph | Separate WASM and statically merged WASM |
| --- | --- |
| Shared-provider diamond | result 23; trace [1,2,3,4] |
| Same artifact, two private provider instances | result 23; trace [1,1,2,3,4] |
| Mandatory unused provider U | result 23; trace [1,2,3,8,4] |
| Explicit alternate independent order (R before L) | result 23; trace [1,3,2,4] |
| Q fails after P succeeds | both fail, trace [1,2]; no public entry/retry |

Both modes refuse an omitted participant (even unused), duplicate
instance, or reversed dependency before effects. During init, a host
callback that attempts reentrant public entry and reentrant init is
refused by the test-only gate in both modes; after successful
completion the ordinary result is 23. Successful and failing schedules
also refuse another init without repeating effects. This establishes
that the existing merge mechanism can realize this *restricted* graph
with mandatory roots and explicit scheduling. It does not establish
generic static linking, reentrant internal import semantics, or
preservation of all guarded-read behavior: `merged` still drops
`guarded`, and the external gate is independent of its local checks.

Code-table probe follow-up: use actual `layoutOf` entry counts (one
each). In addition to base 0/1, shared nonoverlapping bases 5/2 returned
41; shared overlapping bases 3/3 returned 99. The committed [host proof](../wasm/composition-code.proof.mjs)
covers these cases.

#### Proposed next slice (review before implementation)

- Agree on the plan/realization separation and conservative compatibility
  requirements above. The three code-table wiring cases are covered by
  the committed [host proof](../wasm/composition-code.proof.mjs).
  Add small committed, reproducible plan and remaining wiring witnesses.
- Use W3's generated common component as the first static realization:
  internally bound functions, existing `merged` as a mechanism after
  validation, and explicit initialization retention. Preserve the
  independently authored consumer and compare static emitted results
  with currently supported runtime linking. Keep `linkAny`, rooting,
  crossings and FJS runtime selection outside the generic boundary.
- Keep separate WASM binding and multi-`Defines` static linking
  distinct. Do not remove the single-`Defines` restriction or invent a
  generic linker just to satisfy this first slice. Evaluate the R6
  provider-instance witnesses through actual separate-module
  realization, and incorporate R7's initialization findings before
  designing a production loader or a general initialization policy.
- Keep independently generated/handwritten modules and common runtime/
  member reuse primary. Additional target abstraction waits for a
  second target and concrete evidence.

### Related

- [IR definition](../../../doc/sasha-gil/ir/definition.md): binding,
  layout and stages are distinct questions.
- [Modular runtime](../../../doc/sasha-gil/wasm/modular-runtime.md):
  compatible implementation choices.
- [Independent IR examples](./independent-ir-examples.md).
