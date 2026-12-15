# Composition-private bridge: B1 experiment

Proposal for review, not a new language decision. Follow #4608
(direction B), #4611 (obligations), and the isolated V3 stack #4583
and #4618. Source baseline:
[e943c732](https://github.com/functionalscript/functionalscript/tree/e943c732112ea668d9a1ac3d12911aed6b9fb8c3).
N4 follow-up: #4629. Do not merge the integration bundle.

## Existing mechanism limits

At this baseline, types.ts defines Sealed by module, name and variant
subset; Interface supplies ABI, types and signatures, not importer
authority. Module has one optional Defines. The checker unsealable
requires env.own to equal the defining module. This is nominal
authority, not authentication of a module graph or proof of layout
truth. sealType checks the carrier and defining authority.
The specialized linkAny rejects a program with existing Defines.
Do not infer a generic multi-authority linker from runtime linking.

V3 endpoint.f.js exports make and bits; Wire imports bits and seals
the unchanged word into its own subset. Its classifier assumes admitted
values. A malicious provider or classifier can lie and pass IR checking.
The WASM harness binds provider exports directly to Wire; its raw i32
calls are trusted test inputs, not a public nominal ABI.

## B1: bounded static assembly

Keep three independently checked modules and existing IR. Compare
B1a (trusted assembly, capability confinement) with B1b (validated
assembly, explicit import authorization). Neither is a sandbox for
arbitrary JS or WASM with access to the trusted loader.

Use V3's A and B i32 packets and exact selected layouts. Keep public
typed operations separate from the private bits signature. A selected
provider may export bits to the trusted loader; the loader must not
publish its instance, raw exports, bridge function, or raw injection
entry. Only Wire receives the bridge binding. Ordinary IR clients
may call approved typed operations through a restricted interface.
An external raw WASM caller receives neither the private bridge nor
an unchecked nominal injection function. A trusted test harness may
inspect words internally. Public typed operations at the erased WASM
boundary must either remain inside the trusted graph or be wrapped
with an explicit admission contract; do not invent such a contract
for this pure packet witness.

B1a demonstrates capability confinement only. B1b must additionally
validate the actual graph, not trust an importer's self-declared name.
For the closed witness, use a registry of exact selected module
definitions and authorized edges, not caller-supplied descriptors
as authentication. Check unique defining names, interface agreement,
actual target identity, carrier and disjointness, and permitted
function signatures. Reject unauthorized edges before instantiation.
The registry and loader are trusted; arbitrary provider bodies are
not certified by metadata.

## Executable witness matrix

| Case | Expected result / enforcement |
| --- | --- |
| A and B constructors, zero/interior/max fields | Typed injection preserves word; read matches original field |
| Public interface omits bits | Ordinary typed import/call refused by IR |
| Client fabricates expanded interface | May pass standalone IR; B1b graph gate refuses |
| Second provider requests first provider's bridge | B1b refuses even with matching signature |
| Client claims Wire identity | B1b refuses unselected definition or duplicate identity |
| ABI alias or substituted provider with same WASM signature | B1b refuses wrong binding |
| Overlap, unequal width, malformed descriptor | Existing selection/disjointness gate refuses |
| Raw integer or B packet passed to injectA | IR refuses; raw WASM injection is not exposed |
| Unrefined projection, including Boolean kind test | IR refuses; typed match succeeds |
| External i32 caller asks for bits or raw inject | No accessible export/capability; instantiation with public bindings fails |
| Malicious selected provider seals wrong prefix | Record trust boundary; do not claim checker rejects |
| Wire lies about kind | Record trust boundary; do not claim checker rejects |

Run positive and negative cases before and after inlining, lifetime
and owned checking. Validate the final import/export graph as well as
the source graph; a transform must not introduce an unauthorized edge
or publish a private function. Inspect actual WASM imports and exports.
Include a deliberately leaked provider instance as a negative control:
it defeats confinement and must not be mistaken for a supported
public configuration. Record which gate refuses each case. Distinguish
an absent capability from a runtime validation of raw words.

Measure binary sizes and bridge calls against V3's three-module
baseline, not a claim of zero overhead. No timing claim without a
measurement. No memory, allocation, resource transfer or recovery
in this witness. No new production checker, linker or runtime rules.

## Decision gate

B1 is sufficient for this bounded witness only if the graph and
capability checks above succeed without changing IR. It is not
sufficient evidence for arbitrary untrusted module graphs, general
multi-Defines linking, or managed resources.

If B1a succeeds but B1b cannot enforce actual graph identity, record
the missing enforcement mechanism. If B1b succeeds but authority
cannot survive required IR transformations, investigate B2:
restricted interface/linking visibility with explicit importer
authority. If the required conversion cannot be expressed without
exposing carrier authority even to the trusted composition, investigate
B3: narrowly delegated representation authority. Neither extension
is approved by this note. Do not introduce a universal cast.

Keep representation validity, construction authority, privacy,
ownership and resource-domain compatibility separate. N4 shows why
same carrier and nominal identity alone cannot authorize runtime
admission. Counted String/BigInt packs and production Any stay
unchanged. Direction C needs a separate resource witness.

## Implementation handoff

After #4583 and the isolated V3 baseline are available, claim a
separate experimental PR. Reuse the existing V3 proofs and harness
where possible. Keep the gate and loader experimental, following
repository conventions. Report exact revision, scoped compilation,
tests, coverage, actual WASM evidence and remaining trusted facts.
Stop for owner review before any generic IR or production change.

This note is source analysis and an experiment specification only.
No executable B1 result or repository test run is claimed.
