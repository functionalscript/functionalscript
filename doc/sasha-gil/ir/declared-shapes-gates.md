# Declared shapes: evidence for steps 3 and 4

Review checkpoint, 2026-12-28, against
[`2a49bd1eb64b`](https://github.com/functionalscript/functionalscript/commit/2a49bd1eb64bcf5d7ee12bd7e238cd0231a65601).
This is a source audit and a plan for executable evidence, not a design
change or authorization to switch the checker. The owner-approved
[decisions and gates](./declared-shapes.md#brands) stand. Step 8 is
independent of the two gates; the narrow strings' landing is not their proof.

## What is established at this revision

- Step 2 is in main (#4971 and #5006).
  [`sealCounted`](../../../fjs/ir/check/module.f.js) still checks the
  defining module and carrier, then recognizes a new owner, slot
  lend/load, lifetime copy or the old address-free pack. The shapes check
  is an additional veto, not a replacement. With no shapes, the old
  pack rule still decides. The imports of box and String are in
  [`check/pack`](../../../fjs/ir/check/pack/module.f.js).
- [`check/known`](../../../fjs/ir/check/known/module.f.js) checks
  well-formed declarations and uses known-zero/known-one bits for
  matching. It rejects overlap of free patterns with owners and with
  free patterns of another variant, not overlap within a variant.
  `made` patterns are inside `owners` (the latter includes dynamic
  host references). It must supplement, not replace, the construction
  authority and ownership checks.
- Claims (#5027), parameterized String (#5041), static literal layout
  (#5049), and the first two narrow-string parts (#5060, #5065) are in
  main. The rest of step 8 (#5084, #5113, #5128) landed after this
  revision and is not audited here. None of these changes removes the
  old pack rule.

### Address-freedom and canonicality are distinct

For two patterns (mask, value), no word satisfies both iff
`maskA & maskB & (valueA ^ valueB)` is nonzero. At this revision the
reference pattern in [box](../../../fjs/ir/runtime/box/module.f.js)
is `(0xFFF0_0000_0000_0003, 0x7FF0_0000_0000_0002)`.
The short bigint pattern is `(B, B)` where
`B = 0x7FF0_0000_0000_0001`. Applying the expression to the nine
[short-string patterns](../../../fjs/ir/runtime/string/short.f.js)
gives the following conflict bits (hexadecimal).

| Pattern | Against owner | Against short BigInt |
| --- | --- | --- |
| empty, s1x16, s2x16, s3x16, s4x7, s5x7, s6x7, s8x6 | 0x2 | 0x1 |
| s7x7 | 0x8000000000000002 | 0x1 |
| short BigInt | 0x1 | — |

An isolated arithmetic check of these ten rows returned nonzero in
every applicable column. This is an exact bit-pattern argument, not
a proof of the completeness or soundness of the typed evaluator or
of a provider's declaration. It explains why the provenance of the
payload need not authenticate a word as a non-owner once the tag is
proved.

Counterexample to inferring canonicality from non-ownership:
`0xFFF0_0000_0000_0001` matches the short BigInt pattern and does not
match the owner pattern. It is negative zero. The old structural
rule refuses the relevant synthetic seals; a free-pattern test alone
admits that word. This is the deliberate transfer of responsibility
in decision 3, not a newly observed production failure.

## Step 3: canonical zero and the constructor boundary

At the source-audit revision, the candidate paths are as follows.
All must be accounted for on the actual landing tree; the list is
not a claim that a search or these tests exhaust every producer.

| Producer | Source and observed route | Owed witness |
| --- | --- | --- |
| IR short arithmetic, logical operations, shifts, negation and conversions | [BigInt](../../../fjs/ir/runtime/bigint/module.f.js), `shortOf` (lines 144–150), `shortSum`, short division/remainder/multiplication, bitwise paths, `numberToBigInt` | Raw result words, including zero with either prospective sign; one normalization point for every nonconstant constructor |
| Long computation producing a short result | Same module, `big_finish` (479–490) trims zero limbs; `shortOf` when the magnitude fits | Long cancellation, zero limbs, signs, threshold, original ownership released; execute after lifetime |
| Constant zero | Same module, `zero` (289), equality branch of `big_add_signed` (523), zero branches of `bigint_multiply_ir` (532) seal the positive tag directly | These are canonical but bypass `shortOf`; consolidate or explicitly account for the canonical constant in the constructor invariant |
| Lowered bigint literal | [numbers lowering](../../../fjs/ir/from_fast/numbers/module.f.js), `bigintOf` builds `Native.stringToBigInt` with decimal text; linked to BigInt's `stringToBigInt`, which uses `shortOf` / `big_finish` | Compiled zero and signed/boundary literals, including initialized constants; inspect the linked route and raw box |
| User conversion | BigInt's `numberToBigInt`, `stringParseBigInt`, scan and finish paths | Number negative zero and accepted strings such as `"-0"`; both small and large parse/finish paths |
| JS host admission | [JS host](../../../fjs/ir/host/js/module.mjs), `shortBits` (1041–1043) calls [`shortBigintBits`](../../../fjs/ir/runtime/box/module.f.js) (110–113); large admission must be traced through allocation/finish | Read produced bits before host decode; verify both short and long admission, callbacks/effects where applicable |
| C host admission | [host.c](../../../fjs/ir/c/host/host.c) 39–51: `fjs_bigint` trims limbs and builds a short word itself, or calls `big_finish`; `fjs_bigint_i64` calls it. C effects decoding also calls `fjs_bigint`. | Both signs for zero limbs, including all-zero trailing limbs and count zero; two- and three-limb boundaries; test the actual linked C path |

The IR construction is algebraically
`B | ((m & SHORT_MOST) << 1) | (sign << 63)`,
where `sign = 0` if the **masked** magnitude is zero, otherwise
the supplied sign (0 or 1). The chunks at shifts 1, 17, 33 and 49
cover exactly 51 magnitude bits. Consequently the result with any
zero masked magnitude is exactly `B`. Caller range obligations are
still needed to avoid truncation of a non-fitting magnitude.
The JS helper normalizes by the sign of the actual integer; the C
helper tests `negative && m != 0` after trimming. Their separate
implementations are part of the provider/host boundary, not evidence
that all construction literally calls one JS or IR function.

The following independent checks were run during this audit:

- Node v24.24.0, isolated copy of the exact `shortBigintBits`
  function with the two box constants: eight assertions, passed
  (0, -0n, both signs of 1, of the short maximum and of the first
  out-of-range magnitude).
- GCC 14.2.0, `-std=c11 -Wall -Wextra -Werror`: isolated copies
  of the exact `fjs_bigint` and `fjs_bigint_i64` bodies with the
  constants and stubbed long allocation/finish functions. Fifteen
  assertions passed: count-zero and all-zero limbs with both signs,
  trimmed one and maximum with both signs, two- and three-limb
  long dispatch with both signs, and i64 zero, -1 and INT64_MIN.
  The stubs do **not** verify actual long-block ownership or finish.
- The IR formula was checked as an isolated arithmetic model on 16
  sign/magnitude pairs, including zero, 1, the maximum and
  magnitudes with bits outside the mask. The reconstructed chunks matched the formula and zero equivalence
  held for these pairs. This is not IR execution or checker validation.

No repository test suite, coverage or compiler self-build was run
for this checkpoint. A source audit and isolated checks cannot
discharge the gate.

### Executable witness slice (2026-12-28)

Source checkpoint: [`0a1160cbcb07`](https://github.com/functionalscript/functionalscript/commit/0a1160cbcb07b4197f2c4fff73c9a1edd7db1d31),
with the documentation checkpoint and the task claim on top. This
slice changes only proofs and documentation; both the old pack rule
and the declared shapes veto remain in force.

| Proof | Evidence |
| --- | --- |
| [linked BigInt `canonicalWords`](../../../fjs/ir/from_fast/link/bigints.proof.mjs) | Actual linked checked WASM, after lifetime: both JS admission paths, both signs at the short boundary, raw literal and conversion results, cancellation, arithmetic, shifts and bitwise zero. The expected words use independent literal tags, before decoding. Existing `div0` checks canonical cancellation after recovery from long failures. |
| [containers](../../../fjs/ir/runtime/containers/proof.mjs) | Real `big_alloc` / `host_big_limbs` / `big_finish`, both signs, zero and trimmed trailing limbs, short maximum; checked debug, checked release and assumed release paged profiles. The debug heap's live-block count returns to its starting value after each finish. |
| [C host `bigintWords`](../../../fjs/ir/c/host/proof.mjs) | Real emitted and linked C program with `host.c`, not a stub: count zero and three zero limbs, both signs of one, the maximum and first long magnitude, and i64 zero, -1 and the minimum. Print before decoding and drop the returned owners. |

Local checks with the pinned Node 26.15.1 and TypeScript 7.1.2:
`tsc --noEmit`, `npm start test` in `from_fast/link` (19/19)
and `runtime/containers` (4/4), and the native one-directory runner
in `check` (69/69) and `check/known` (8/8). The focused actual host
proofs were invoked from their exported `proof` leaves, not by
importing a proof file and counting successful import as execution:
linked `canonicalWords`, `run`, `div0`; containers `debug`,
`release`, `assumed`; and C `bigintWords` with GCC 14.2.0.
All those focused leaves completed successfully. A separate native run
using `register` restricted to the three changed host-proof files
finished 22/22 (including the thirteen C host leaves with GCC); after
the last raw-mask refinement, `canonicalWords` also passed separately.
The whole-repository suite and coverage remain CI's work.

Mutation experiments used a disposable worktree of the production sources
with the test additions. Each change was restored; no checker change
is part of the witness slice. The following failures were observed:

| Mutant | Outcome |
| --- | --- |
| IR `shortOf`: replace `shl(if_(eq(mm, n(0n)), n(0n), s), n(63n))` with `shl(s, n(63n))` | Old checker refuses `any.big_finish` at the pack gate before execution. |
| Same IR mutant, with the temporary shadow condition `pack || def.shapes !== undefined && unfree(def, kinds(env, target), b[1]) === null` in `sealCounted` | The actual linked checked WASM executes; `canonicalWords` fails on `add(-3,3)`: `fff0000000000001` instead of `7ff0000000000001`. |
| JS `shortBigintBits`: set sign using `v <= 0n` instead of `v < 0n` | Admission word fails on zero. |
| C `fjs_bigint`: replace `negative && m != 0` with `negative` | `bigintWords` fails on signed zero (GCC). |
| JS `shortBigintBits`: change the magnitude shift from 1 to 2 | Admission word fails on one (`7ff0000000000005` instead of `7ff0000000000003`). |

The experiment with the shadow condition is a negative proof of why the
constructor invariant matters. It is **not** a proposed checker patch:
it is not the four-class audit, and it does not establish that all
other relaxed seals are safe. The remaining production/host route
inventory, including initialized constants and callback/effect
admission, and the differential table remain open. The native witness
was run with GCC; no local clang result or whole-compiler self-build
is claimed. The latter and cross-platform CI are landing gates, not
inferred from these proofs.

### Preliminary shadow audit on the same main (not the gate)

In a separate checkout of `0a1160cbcb07`, observe the address-free
branch of `sealCounted` just before `if (pack)`, without changing its
return. For each typed operand record the function name, target, owned
stage, typed term, `pack`, whether shapes are declared, carrier
subtyping and `unfree(def, kinds(env, target), b[1]) === null`.
The old local decision requires carrier fit, pack, and no shapes veto;
the candidate requires carrier fit, a declaration and a successful
`unfree`. Deduplicate identical records separately per experiment.
For the synthetic `packing` fixture only, supply stock Any's
`defines.types[0][1].shapes`, retaining its synthetic hooks and omitting
shapes from the deliberately narrower i32 carrier case. Run
`proof.addressless()` with the old checker, then import the original linked
BigInt and containers host proofs (their module-scope compilation).
All three completed. The synthetic old-checker assertions still passed.

| Sample | Both accept | Old accepts, candidate refuses | Old refuses, candidate accepts | Both refuse |
| --- | ---: | ---: | ---: | ---: |
| Synthetic, with shapes | 8 | 0 | 19 | 8 |
| Synthetic, shapes absent | 0 | 0 | 0 | 16 |
| Linked BigInt baseline compilation | 78 | 0 | 0 | 0 |
| Containers baseline compilation | 100 | 0 | 0 | 0 |

These are **229 unique observed typed records within samples**, not
a count of whole-module checker outcomes, every seal or every provider.
The production samples may overlap; terms refused before the typed pack
branch, new owners, slot and copy paths are not counted. No-declaration
acceptance and the full provider inventory still need a wider audit.

For the 19 synthetic local relaxations, the line numbers below refer to
[`addressless.proof.f.js` at the sampled commit](https://github.com/functionalscript/functionalscript/blob/0a1160cbcb07b4197f2c4fff73c9a1edd7db1d31/fjs/ir/check/addressless.proof.f.js)
(before the two added scratch lines). Each old pack refuses and the
stock declaration's free-pattern test plus carrier fit accepts.

| Source lines | Count | Classification |
| --- | ---: | --- |
| 88–89 | 2 | String unbranded or masked payload. These bits fit the short String shape; the pack-specific provenance obligation is replaced by the no-owner/tag proof, not by permission to seal an imported type. |
| 110, 118, 127, 148, 210, 235 | 6 | BigInt sign or chunks can disagree: literal negative zero, a forged or out-of-range comparison, a different magnitude local, unrelated chunk locals, or an incorrect first chunk shift. The possibility of negative zero is transferred to the trusted canonical constructor invariant; the raw witness and mutation result demonstrate why. |
| 181, 187–191, 193–194, 202, 221, 228 | 11 | Other expressions for the supplied nonzero constants, omitted zero chunks/zero sign, redundant bits, different conditions or mask syntax. Free-pattern proof does not require the old syntax; these concrete constant words remain canonical. |

The classifications do not authorize the production checker switch.
They make the next full audit more targeted; an arbitrary provider
satisfying only the broad declaration still need not be canonical.

### Evidence to land with step 3

1. Rebuild the four-class shadow table on the actual base, including
   production runtime and synthetic declarations. The historical
   [step 2 table](./declared-shapes.md#step-2-as-built-2026-12-24-local)
   gives 208 accepted address-free packs, 53 new owners and 26 refusals
   (15 retained and 11 relaxed: two provenance, five another form,
   four provider obligations). Those counts were reported at that
   revision and have not been reproduced here. For every changed
   outcome identify the function/term, actual type/variant, declaration,
   both checker decisions and the preserved or transferred invariant.
   Never infer current counts from the historical table.
2. The synthetic `packing` module in
   [addressless.proofs](../../../fjs/ir/check/addressless.proof.f.js)
   declares an Any-like type without shapes and uses synthetic hooks.
   Give the differential witness a faithful declaration and separate
   raw `isFree` results from entire checker outcomes. Retain negative
   witnesses for arbitrary counted types without shapes, foreign
   defining modules, unknown tags, possible owners, and invalid
   new-owner/slot/copy constructions. The existing nominal,
   provenance, slot, ownership and failure checks must still hold.
   Inventory old accepted packs without declarations and migrate or
   explicitly account for them; do not silently accept arbitrary
   address-free sealing.
3. Exercise the listed producers on raw 64-bit words, not only decoded
   values (a decoder may turn negative zero into 0n). Expected zero is
   `0x7FF0_0000_0000_0001`, never
   `0xFFF0_0000_0000_0001`. Cover both signs of 1 and
   `2^51 - 1`, both signs of `2^51` (long), subtraction/cancellation,
   multiplication by zero, division/remainder yielding zero, shifts,
   bitwise operations, negation and parsing; exercise JS and C
   admission with raw words, including a signed zero limb list in C.
   Include the actual long-to-short finish and check ownership after
   success, throw and recovery where relevant.
4. Mutate zero-sign normalization separately in the IR and C
   constructors and alter a short-packing mask or shift. Confirm that
   the appropriate raw-bit witness fails. JS's typed integer has no
   negative-zero value; a mutant that sets zero's sign must fail its
   raw-bit witness. Re-run relevant existing proofs, including
   [linked bigints](../../../fjs/ir/from_fast/link/bigints.proof.mjs),
   [known bits](../../../fjs/ir/check/known/proof.f.js) and
   [shapes](../../../fjs/ir/check/shapes.proof.f.js), after lifetime and
   linker inlining, and preserve the effects and actual checker order.
5. Document the trust boundary: a client cannot seal an imported type;
   a module defining its own broad free pattern can construct anything
   that pattern allows. Composition of the stock canonical providers
   is a distinct obligation. A generic pattern check alone does not
   prove that an arbitrary provider has only one constructor. If all
   stock production/host routes cannot be shown to maintain canonicality,
   or the guarantee is required independently of provider trust, return
   to the already documented forbidden-pattern fallback in decision 3
   for owner disposition. Do not switch the checker first.

## Step 4: brands and nine short layouts

Start only after step 3 has landed and its evidence was independently
reviewed. Decision 2 permits removing `CodeUnit`, `Unit7`, `Id6`,
`code_unit_of`, `unit7_of`, `id6_of` and `extractsCodeUnits`;
it does not permit deleting or widening the nine compact encodings.
The original source audit is from 7fbe9b97, not the future step 4 base.

- [ ] On that base inventory all production and test uses of the brands,
      constructors and mark across types, check, lifetime, inlining,
      printing, WASM and C, runtime and lowering. Distinguish generic
      named types and abstract-type provenance that must stay.
- [ ] Pin empty, s1x16, s2x16, s3x16, s4x7, s5x7, s6x7, s7x7, s8x6:
      exact raw box, masks, field shifts, length and UTF-16 unit
      round-trips in the [short codec](../../../fjs/ir/runtime/string/short.f.js),
      IR constructors, literals and host admission/reading. Exercise
      alphabet and width boundaries, 0x7f/0x80, 0xff/0x100, lone
      surrogates, pairs and the spill to long strings.
- [ ] Compare both checker stages and terms after inlining. Retain
      witnesses for unknown or too-wide fields, shifts by 64 and
      nonliteral shifts, negative ranges, 32-/64-bit treatment,
      disagreeing branches and malformed shapes. Include the
      [parked pack edges](../../../fjs/ir/todo/addressless-pack-edges.md):
      effectful normalization, marked extractor inlining and
      variant-name collisions. Resolve by the general rule and its
      actual construction authority, not a new String-specific exception.
- [ ] Compare emitted WASM and C bytes to the same fresh base, same
      target and settings, stock and narrow where supported, paged
      and arena variants in release and checked builds. Keep all
      nine layouts byte-identical even if printed IR and its types
      change. Run scoped tests, compilation and coverage; CI, and
      compare compiler self-build output through C and WASM.

**Disposition:** step 3 gated; step 4 gated. This checkpoint adds
source evidence and a reproducible acceptance agenda, not checker
changes, brands removal, or independent implementation sign-off.
