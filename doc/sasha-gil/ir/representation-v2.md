# V2 experiment in pure encoded sums

**Recommendation.** Keep the existing sealed subset and match machinery for
a single trusted provider. `disjoint` is a separately tested layout
predicate. `compose(manual)` generates the fixed `packetA` then `packetB`
pair and does not call that predicate. Sasha's decision is whether callers need
independently nominal alternatives to retain their identity across providers.
That stronger requirement would need a design for authority and linking
before changing IR. No first-class sum is justified by these two packets.

Baseline `ff88ef37730db8c4e825c798d01bb4bc767ab8fd` on main. V1
[#4488](https://github.com/functionalscript/functionalscript/pull/4488)
was open. Its checked scalar approach sufficed as a reference. V2 uses the
existing IR directly and has no dependency on V1 files. The [implementation](../../../fjs/ir/encoded-v2/module.f.js)
and [proofs](../../../fjs/ir/encoded-v2/proof.f.js) are isolated experiments.

## Representation and authority

Packet A has fixed high nibble A, a 12-bit sequence and a 16-bit payload.
Packet B has high nibble B, a 20-bit identifier and an 8-bit status. Each
definition specifies the width of every field. Contiguous fields make
internal overlap unrepresentable. The finite grammar checks positive integral
widths, exact coverage, prefix fit and a common carrier. The two-layout
lowerer deliberately accepts only this pair and order. Its masks for reading
the low fields are specialized to these formats.

For cubes with masks m and values v, a set bit in
`(v1 ^ v2) & m1 & m2` demands contradictory bits in every common word.
Without such a bit the two sets of fixed bits can be satisfied together.
The proof rejects the three-bit prefix 101 overlapping 1010, distinct names
with identical bits, mismatched widths, malformed fields and overflowing
arguments. Mask overlap can conservatively refuse two narrower validity
domains. For example a sign bit separates positive and negative magnitudes,
but the negative cube still contains negative zero. Excluding it requires
a nonzero magnitude check. This is a design observation about the optional
second witness.

There are two classifier domains. `raw` returns 0, 1 or 2 (outside) and
never introduces a sealed value. The internal kind hook, exposed through
`tag`, may use the complement of A **only on valid Packet inputs**.
Host calls to tag, inject and read must supply such values. A WASM i32
signature cannot enforce this. Neither classifier can establish liveness.

The provider defines both copy variants in Wire.Packet. Constructors seal
the corresponding subset and injection widens the subset to Packet.
The IR requires count hooks for a copy list, so this provider supplies
identity dup and empty drop. All alternatives are copyable and no path in
the measured reader calls either hook. Classifying an integer supplies
neither a closed CodeUnit nor permission to seal outside Wire. The negative
proof checks the actual external seal diagnostic. Inside Wire, the checker
**accepts** a B word sealed as A. The provider is trusted for the relation
between bits, kind and variant. A successful descriptor check applies to
the generated definitions only. Independently declared layouts become
variants of one nominal type here. Independently sealed provider values
cannot be injected by this widening rule.

## What the checker proves

The first match arm binds A and the default binds its complement B. Both
pass to subset-specific readers, returning u16 and u8 joined as u16.
A nested match on the A binder also passes. The proof runs inline, lifetime,
check (including the separate owned checker), and emit. Two imported calls
feed a constructor and an injection used as a match operand. The emitted
calls are first, second, makeA, injectA and kind, each once. The read
functions inline into their respective arms.

A minimal counterexample is `if_(eq(call('self', 'kind', [v]), n(0n)),
call('self', 'readA', [v]), n(0n))` for v of type Packet. The checker
rejects the call. The Boolean comparison carries no subset binder, even
when the predicate calls the registered hook. Direct projection without
narrowing and calling readA on the B binder also fail. Use the match binder
where a function requires a subset.

| Approach | Executed guarantee | Trusted assumptions or estimated work |
| --- | --- | --- |
| A, hand-written sealed | Checked arguments, nominal subset calls, exhaustive match and unchanged injection | Provider supplies correct tag constants, projections and kind. The harness shares the raw probe with B. It does not run the layout predicate. The production checker has no disjointness obligation. |
| B, static descriptor | Generates scalar constructors and mask tests for the fixed pair. Prefix fit, coverage and disjointness are proved separately on `disjoint`. Generation does not call that predicate. | Same provider authority as A. The experiment specializes two read masks and restricts the supported pair. A descriptor is unnecessary at runtime. |
| C, first-class sum | Design estimate only | Requires nominal alternative membership and compatibility in type equality, signatures and interface linking, validated introduction, subset and complement facts through joins and inlining, and carrier agreement for locals, calls, indirect calls, blocks and loops. Lowering must preserve the discriminant and avoid duplicate evaluation. |

The present checker handles ordinary sealed types throughout. Cross-provider
contract enforcement belongs to V3. Resource transfer, storage and recovery
would require separate evidence. The classifier is a fixed two-case probe
independent of the N2/N3 synthesis investigation.

## Emission and execution

Run `.\dev.ps1 node doc/sasha-gil/ir/representation-v2.mjs` at the root.
The [companion](./representation-v2.mjs) prints WAT, module lengths and
body payload lengths including local declarations and end. It instantiates
each binary. Each sealed configuration passed six cases (minima, examples
and maxima) and all sixteen raw prefixes. A produced `0xa123_4567` and
returned `0x4567`. B produced `0xb123_4567` and returned `0x67`.

| Module | Total bytes | Body sizes in bytes |
| --- | ---: | --- |
| Scalar | 211 | makeA 17, makeB 17, tag 18, read 27 |
| Explicit tag plus word | 88 | read 24, two i32 arguments |
| A after inline | 392 | dup 4, drop 2, kind 18, raw 48, constructors 17 each, injections 4 each, tag 6, read 26 |
| B before inline | 440 | dup 4, drop 2, kind 26, raw 48, constructors 17 each, injections 4 each, readA 9, readB 8, tag 6, read 21 |
| B after inline | 400 | Same as A except kind 26 |

The explicit control passes a discriminator alongside the word. Its reader
assumes the caller already supplied the tag. Module totals include different
exports, metadata and hooks. Compare corresponding bodies for operation costs.

- Both constructors emit a folded prefix constant, get x, constant shift
  distance (16 or 8), shl, or, get y, or. There is no field truncation mask.
- Both injections emit only `local.get 0`. The standalone function boundary
  still costs a call when retained.
- A uses `i32.shr_u 28` followed by comparison with 10. B uses AND with
  0xf0000000 and comparison with 0xa0000000. The larger signed LEB constants
  account for eight bytes. This is a choice of test spelling. A descriptor
  could lower a contiguous prefix to the same shift.
- Inline read uses get, call kind, const 0, eq, if, then one get/const/and
  per branch. No extra locals or repeated kind call appear. Only the chosen
  low field runs. High fields have no extraction instructions. Raw admission
  recomputes the mask in the second arm. Calling tag and read separately
  repeats classification. The kind hook itself stays out of line.

Two runs gave median elapsed milliseconds per million alternating reads
of 16.58 and 15.22 for scalar, 33.73 and 25.95 for A, 52.82 and 25.74
for B. Each median uses seven rounds after one warm-up. These include the
JavaScript loop, WASM boundary and concurrent machine load. The spread
precludes a reliable speed ranking.

## Validation

Tested sources at `35a2d548b5bec4a9bb660b2b144f9c910fdc44c7` on Windows x64, Node v26.15.0 via mise. The follow-up commit adds this record. The IR suite includes checker, refinement, inline and lifetime proofs. Coverage requires 100% of lines, functions and branches.

| Directory | Command | Exit | Observed summary |
| --- | --- | ---: | --- |
| Root | `.\dev.ps1 tsc --diagnostics --pretty false` | 0 | Files:              2315 |
| fjs/ir | `..\..\dev.ps1 npm start test` | 0 | Number of tests: pass: 670, fail: 0, total: 670 |
| fjs/ir/encoded-v2 | `..\..\..\dev.ps1 npm start cov node` | 0 | Coverage: 1 passed, 0 failed, 1 total (0 cached) |
| Root | `.\dev.ps1 npm start compile` | 0 | .f.js: 1423 checked |
| fjs/ir/encoded-v2 | `..\..\..\dev.ps1 npm start compile` | 0 | 2 files checked |
| Root | `.\dev.ps1 node doc/sasha-gil/ir/representation-v2.mjs` | 0 | 3 modules passed 6 packet cases and 16 raw prefixes each |
