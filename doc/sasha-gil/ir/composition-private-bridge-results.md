# Composition-private bridge: B1 results

Executable results of the B1 experiment specified on
[#4632](https://github.com/functionalscript/functionalscript/pull/4632)
([spec at 887bca52](https://github.com/functionalscript/functionalscript/blob/887bca52288a21f44146486b38bfd4bb834fe8da/doc/sasha-gil/ir/composition-private-bridge-experiment.md)).
Experimental code, no production change. Architecture ownership stays
with the S6 owner; this note reports evidence and stops at the decision
gate.

Code: [fjs/ir/bridge-b1](../../../fjs/ir/bridge-b1/module.f.js). Base:
the isolated V3 tree of
[#4618](https://github.com/functionalscript/functionalscript/pull/4618)
at `c73b5ddf89`. PacketA, PacketB, `endpoint`, `compose` and the V2
`disjoint` helper are reused unchanged; no IR checker, linker, emitter or
runtime file changes.

## What was built

- **Registry** (trusted, exact): PacketA and PacketB, each with its V3
  module, a public interface (`make` only), its bridge interface (V3's
  `bits` interface) and its layout; Wire, `compose(a, b)` unchanged, with
  the public interface `injectA`, `injectB`, `read` and the right to
  import the bridges of PacketA and PacketB. Wire's type is shown to
  clients without `kind`, so a client cannot branch on it.
- **Pipeline**: inline pass (optional), lifetime pass, checker with its
  owned stage, emitter: the same passes V3 measured.
- **B1a** (`trusted`, `module.mjs`): fixed assembly. The loader
  instantiates the three modules, binds Wire's bridge imports to the
  providers' `bits`, keeps every instance, and instantiates an IR client
  against the public bindings only (`PacketA.make`, `PacketB.make`,
  `Wire.injectA/injectB/read`). No graph validation.
- **B1b** (`validated(registry, inlined)`): an assembly request (nodes and
  explicit links) passes `gate` before anything is compiled, the fixed
  pipeline, `finalGate` on the emitted graph, and a comparison of the
  compiled bytes' reflected imports and exports with the emitted ones,
  before any instance exists. Each instance is given only the functions
  its links name, taken from the provider's own instance. The caller
  receives the clients' published exports and nothing else. The registry
  and the inline flag are the trusted assembler's; no exported function
  instantiates a plan a caller built, and no caller chooses the pipeline.
  `validatedInternals` (same path, answers every instance) is for the
  trusted harness only.

The B1b gate checks: unique node and defining identities; each selected
node structurally equals its registered module; a node outside the
registry defines no types; each registry entry's interfaces equal what
its module exports, under its own identity; every import bound by
exactly one link, to a selected node, with import name, ABI and link
target all equal; the imported interface equal to the provider's public
or bridge interface; a bridge only to a composition registered for it;
bridged providers share the composition's carrier, with a layout of the
carrier's width, pairwise disjoint (V2 `disjoint`); after transforms,
every WASM import is a function of a linked interface at the provider's
export type, every module exports exactly its registered set, no module
has a start function (a module with constants exports `init` and is
refused), and a client's published export has the WASM type of its
source signature; a client publishes only exports whose parameters are
`u32`, `i32`, `u64`, `i64` or `f64` and whose result is a number. The
gate also refuses a node importing one name twice and a registry
selecting one identity twice. It checks names, edges and types, not
bodies: the pipeline and the emitter are trusted to preserve meaning.

## Running it

```sh
cd fjs/ir/bridge-b1 && npm start test && npm start cov node
node --test --test-name-pattern=bridge-b1 fjs/emergent_testing/js-only.mjs
```

Local results on the PR head (Linux x64, node 26.15.0, tsc 7.0.2): 15
FunctionalScript proof cases pass, `module.f.js` at 100% line, branch
and function coverage; 10 host proof cases pass; whole-tree `tsc` clean;
`fjs compile` accepts `module.f.js` and `proof.f.js`; the V3 proofs and
`representation-v3.mjs` still pass.

## Enforcement ledger

Proof keys are `proof.f.js` (F) and `proof.mjs` (H) entries.

| # | Witness | B1a | B1b | Layer | Proof |
| --- | --- | --- | --- | --- | --- |
| 1 | A and B, zero/interior/max fields | pass | pass | trusted harness (raw `i32` calls) | H `b1aPackets`, `b1bPackets` |
| 2 | Injection keeps the word | pass | pass | Wire body (`seal(left, bits(v))`) | H same |
| 3 | Projection only after typed match; Boolean `kind` test does not narrow | pass | pass | IR checker, before and after inline | F `narrowing` |
| 4 | Client calls `bits` through the public interface | refused | refused | IR checker | F `publicOmitsBits` |
| 5 | Second provider asks for A's bridge, exact signature | n/a (fixed graph) | refused | graph gate (edge authority) | F `secondProvider` |
| 6 | Client fabricates an expanded interface of A with `bits` | IR passes; LinkError | refused before instantiation | B1a: WASM binding; B1b: graph gate | F `fabricatedInterface`, H `b1aBridgeRefused`, `rawInjection` |
| 6b | Client rewrites Wire's interface to take and answer `u32` | **IR passes, instantiates, publishes `forge(word)`** | refused | B1a: none; B1b: graph gate | H `rawInjection` |
| 7 | Client claims Wire's identity | not reachable (fixed graph) | refused (not the selected definition; defines types; duplicate definer) | graph gate | F `wireIdentity` |
| 8 | ABI substitution, same physical signature | **alias `PacketA` → ABI `PacketB` accepted; with a forged numeric `make` it runs B's constructor where the IR names A's (`mk(0x123, 0x45)` = `0xb001_2345`)**; with A's typed signature the alias is accepted but unused | refused (link target, ABI, body identity) | B1a: none; B1b: graph gate | F `abiSubstitution`, H `abiAlias` |
| 9 | Overlap, 64-bit width, malformed layout, bridge without layout | V3 `compose` refuses | refused | selection and disjointness gate | F `layouts` |
| 10 | Raw integer or B packet to `injectA`; client seals A | refused | refused | IR checker, plain and after inline/lifetime/owned | F `rawInjection` |
| 11 | After inline, lifetime, owned: same imports, exports, bridge calls; a transform that adds an export, an edge, a start function or `init`, or changes a published export's type | not checked | refused | emitted-graph gate (names, edges, types; bodies trusted) | F `selected`, `transforms`; H `sizes` |
| 12 | External caller gets no bridge or raw injection entry | bridge: LinkError; `Wire.injectA` is a public binding | published surface is `C.echo` only | B1a: loader + WASM binding; B1b: loader + publication rule | H `b1bSurface`, `b1aBridgeRefused` |
| N1 | Leaked provider and Wire instances | confinement gone: `injectA(0xb000_0005)` reads as B | same, if the loader leaks | loader capability boundary (trusted) | H `leakedInstance` |
| N2 | `make(0x1000, y)` at the erased boundary | writes B's prefix into an A packet | not reachable from a published entry | erased `u(12)` parameter; publication rule | H `leakedInstance`, F `published` |
| N3 | Malicious provider seals B's prefix as A | IR passes | refused unless registered; once registered, Wire misreads | trusted implementation | H `maliciousProvider` |
| N4 | Wire's classifier lies | IR passes | refused unless registered; once registered, misreads | trusted implementation | H `dishonestClassifier` |
| N5 | Registry that publishes `bits` and hides `make` | n/a | **accepted** | trusted registry | F `abiSubstitution` |

A missing export is not validation of a raw word: nothing in B1 checks a
word. N1 and N2 show what any `i32` caller holding a typed entry can do.

## Adversarial review of the gate and loader

Review at `660c04e7`, after ChatGPT's source review on #4637. Defects
found and fixed in this PR, each with a witness:

- **Forgeable plan.** `instantiate(plan)` was exported and took any
  `Plan`, so a host caller could skip both gates. Now private; only
  `validated` and the harness's `validatedInternals` instantiate, and
  both run `assemble` first.
- **Caller-chosen transform.** `validated` took the transform, so the
  module compiled after the gate was the caller's choice. Now the
  pipeline is fixed (`inlined` flag only). Transform witnesses call
  `assemble` directly, as the trusted harness.
- **Emitted surface.** `finalGate` did not refuse a start function or
  compare a published export's emitted type with its source signature;
  it does now (F `transforms`).
- **Ambiguous names.** A node importing one name twice (the checker
  refuses it later) and a registry selecting one identity twice are
  refused by the gate itself (F `links`).
- **Witness 8 overstated.** The alias with A's typed signature was
  accepted but unused. A reachable alias with a forged numeric signature
  now shows B's constructor running in B1a (H `abiAlias`).

Checked and held: the validated modules are the compiled ones (same
objects, fixed pipeline, reflected bytes compared); every actual import
is a function of a linked interface at the provider's export type;
binding and validation read the same links and interfaces; published
exports are only the clients' boundary-exact exports; no provider or
composition instance is returned; witness modules have no constants,
so nothing runs at instantiation.

Trusted, not defects: the registry (N5), the pipeline and emitter
(meaning of bodies), the request being FunctionalScript data (plain,
immutable; a host object with getters is outside the contract), the
loader and its internals (N1), and any host code, which can always
compile WASM of its own: confinement is of the loader's instances.

## Finding: ordinary IR clients cannot complete a round trip

V3's packet types are linear (no `dup`, `drop` or `copy`), and every
typed operation borrows its argument. A client function that makes,
injects and reads is refused by the owned stage: `$0 is left over, and
Packet is linear: nothing drops it` (F `ownership`). A client can write
functions over borrowed packets, but such a function takes a sealed word
and may not be published. So in the selected witness the public typed
interface type-checks for clients, and the only executable positive path
is the trusted harness, as in V3.

The follow-up [O1/O2 results](composition-ownership-results.md) test two
ways out without changing V3: O1, copyable packets (counted, every
variant copy, no-op hooks), executes the round trip through B1b's
published boundary with no IR change; O2, consuming injection with
linear packets, holds the client contract but cannot be built, because a
defining module cannot end an owned linear value of its own type.

## B1a and B1b compared

| | B1a | B1b |
| --- | --- | --- |
| Guarantees | Private exports never reach a client instance by name. | Plus: the source and emitted graph match the registry; no fabricated, aliased or substituted interface; published surface free of sealed and narrow parameters. |
| TCB | Loader, its fixed wiring, provider and Wire bodies, emitter, WASM engine. | Same, plus the registry contents and the gate. The fixed wiring becomes data the gate checks. |
| Independent compilation | Each module through the same pipeline; no cross-module inlining. | Same. |
| Module identity and binding | By `(module, name)` at instantiation; the client's interface is not checked. | Identity is the registered source; binding is per link, function by function, from the provider instance. |
| Interface forgery | Bridge requests fail to link; forged typed entries (6b) and aliases (8) succeed. | Refused before instantiation. |
| Capability leakage | Confined while the loader keeps the instances (N1). | Same. |
| Transform stability | Not checked. | Emitted graph re-checked; synthetic edge and export additions refused. |
| Complexity | `trustedInternals` and `trusted`: about 30 lines of host code. | `module.f.js`: 304 lines with docs and the registry; `instantiateInternals`, `instantiate`, `validated`: about 40 lines of host code. |
| WASM sizes | PacketA 108, PacketB 108, Wire 280, Wire inlined 240 bytes. | Identical: B1 adds no WASM; the modules are V3's. |
| Bridge calls | 1 static call per injection (`injectA` → `PacketA.bits`), 0 in `read`, before and after inlining. | Same. |
| Unchecked | Everything in the B1b row plus client interfaces. | Registry contents (N5), provider and classifier truth (N3, N4), the loader (N1), the emitter and the engine. |

Sizes are measured with the same pipeline as the V3 baseline
(`lifetime`, `check`, `emit`, `write`, optional `inline` first); they
match the V3 numbers exactly. No timing was measured, so no claim is made
about run time or assembly time. "Same word" is not "zero overhead":
each injection still makes one cross-module call.

## B1b guarantees

Under the trusted registry, pipeline, emitter and loader: only the
registered definitions are compiled under registered identities; every
import edge is one the registry authorizes, bound function by function
to the selected provider's own instance; the bridge reaches only the
composition registered for it; bridged layouts share a carrier and are
disjoint; and an external caller receives only clients' exports whose
WASM values are all values of their IR types. B1b does not validate raw
words, provider bodies or classifiers, and it does not give ordinary
clients an executable ownership round trip (the ownership finding above).

## Decision gate

B1b succeeds for this bounded witness without changing the IR, under
these conditions:

- a closed, trusted registry of exact definitions and their authorized
  bridge edges;
- a trusted loader that compiles from validated IR, keeps every provider
  and composition instance, and binds per link;
- clients are IR modules the loader compiles, never raw WASM;
- only boundary-exact numeric exports are published; typed operations
  stay inside the trusted graph;
- the gate runs again on the emitted graph after every transform.

B1a alone is not sufficient: capability confinement hides the bridge by
name, but an IR client's interface is its own unchecked claim, so a
client can bind Wire's typed entries at `i32` (6b) or alias one provider
as another (8).

Not established: untrusted provider bodies or classifiers, open graphs,
registry authoring, raw WASM clients, any admission of raw words, and
ordinary clients composing owned packets (the ownership finding).

## Recommendation

1. Retain B1b as the bounded static-assembly mechanism for the witness;
   it needed no new IR form. B1a should not be used without the gate.
2. Treat the ownership finding as its own decision before any claim
   about ordinary clients using the public interface: copyable packet
   types (O1) or owning entry points (O2), per the
   [O1/O2 results](composition-ownership-results.md).
3. Investigate B2 only if authority must hold without a trusted
   registry: the evidence locates the missing mechanism in importer
   interface authentication (6b, 8), which today lives outside the IR.
4. Nothing here motivates B3: Wire converts through the bridge without
   any carrier authority beyond its own type.
