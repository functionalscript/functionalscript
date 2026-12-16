# Composition authority and ownership

Research note, not an approved IR extension. Follows direction B (#4608),
the B1 specification (#4632), implementation (#4637 at
660c04e7231f70b0da26bd8260d31259babbbeea), and N4 (#4629).
Source baseline e943c732112ea668d9a1ac3d12911aed6b9fb8c3.

## Two independent contracts

For a selected provider P and composition W, let V_P be admitted
values, E_P their physical encoding, and V_W,P the corresponding
admitted subset of W. A bit-preserving injection j must satisfy

    j: V_P -> V_W,P
    E_W(j(v)) = E_P(v)

This is a representation obligation, not a proof of ownership.
Disjoint conservative envelopes for selected providers establish
unambiguous classification of admitted words, not validity of every
word in an envelope. The selected provider and classifier bodies
remain trusted in B1.

Separately specify the ownership transition of j. The same physical
word can denote a copyable value, an owner, or a borrow. Equal words
do not imply equal resource domains, lifetime or authority.

## Authority is scoped to an operation

The following are analytical distinctions, not proposed IR primitives.

- Define: establish a nominal type and its implementation.
- Introduce: construct an admitted value of that type.
- Observe: obtain its carrier.
- Compose: convert an admitted value into a selected composition.
- Transfer: consume one owner and establish another responsibility.
- Duplicate: establish an additional owner, if permitted.
- Dispose: discharge a responsibility according to its contract.

An authorization to compose P into W does not grant the caller
arbitrary introduction or observation of P. In B1 the trusted
composition does observe the carrier via a selected bridge; ordinary
clients do not. B1 does not enforce a semantic restriction on what
trusted Wire does with observed bits. Do not confuse an operation
authorization with a proof of the implementation.

The minimal experimental authorization is a selected source definition,
target definition, operation and exact signature, authorized graph edge,
and representation obligation. The ownership mode belongs to the
operation signature and its semantic contract, not to a layout mask.
No new descriptor syntax is proposed.

## Ownership transition obligations

| Mode | Input responsibility | Output responsibility |
| --- | --- | --- |
| Copyable | No linear obligation | Copyable value, no new resource obligation |
| Move | One live owner consumed | One live owner transferred |
| Duplicate | Source owner retained | Additional owner acquired by authorized operation |
| Borrow | Source owner retained | Borrow bounded by source lifetime |

A move must not create an additional independently usable owner.
A borrow cannot become an independently owned result without an
authorized acquisition. A copyable source cannot be used as proof
of ownership of an unrelated resource. These are semantic obligations;
the table does not assert that every row is expressible in current IR.

For a move of a resource, the resource identity and domain must be
preserved or an explicit transfer protocol must establish the new
responsibility. A pure packet witness cannot prove that protocol.
A terminal operation must discharge the resulting owner. Normal-path
linearity is distinct from trap cleanup and recovery.

## Existing IR evidence

At the pinned source revision:

- types.ts: Param has optional own mode. Signature describes params,
  result, returns and counting effects. returns denotes returning the
  same owned parameter, not a general nominal conversion.
- SealedDef has carrier, variants, kind, dup, drop and copy.
- check/module.f.js: unsealable restricts seal/unseal to the defining
  module. sealType checks the integer carrier and authority, not the
  truth of a layout. sealCounted has specialized introduction rules.
- The definition check rejects copy variants without dup/drop:
  "names copy variants, and only a counted type has them".
  Thus O1 cannot simply declare an uncounted copyable sealed type
  under this rule. A counted type with all variants copyable is a
  candidate; its actual interface, hooks and execution still need proof.
- guide/values.md distinguishes copyable, counted and linear values,
  and explicitly excludes recovery guarantees from normal-path checks.

B1 uses a trusted registry and exact interface binding, not a new
checker authority. B1a admits forged signatures. B1b refuses them
within the bounded graph. The current positive packet execution uses
a trusted harness, not an ordinary-client ownership round trip.

## Decision witnesses

O1: ordinary client constructs, injects, reuses and discards a pure
packet, returns a numeric result through B1b. Verify actual hooks,
interfaces, lifetime operations and emitted imports. No fake hooks.

O2: ordinary client constructs a linear packet, transfers it through
an owning injection and consumes the resulting owner in a terminal
operation. Refuse repeated transfer, use after transfer, abandonment
on normal return, foreign nominal input and unauthorized conversion.
Check whether crossing raw bits loses the ownership obligation;
do not assume that a consuming signature proves resource transfer.

Both: compare plain and inlined pipelines, exact bindings, public
surface and actual execution. Keep the representation layout fixed
where possible. Report changes to sealed definitions separately.

A future resource witness must additionally track an observable
resource identity, acquisition/release balance and domain. It belongs
to direction C, not this packet experiment.

## Decision gate

Retain B1b for the bounded witness pending review. Defer B2/B3.
Do not infer a need for a new type former from the current copy rule
alone. If O1 or O2 fails, isolate the smallest rejected term and
identify whether the limitation is interface, ownership, introduction,
or lifetime. Compare existing mechanisms before proposing changes.

No production Any, checker, linker, String/BigInt or runtime change
is authorized. This is source analysis and a semantic contract;
no new executable proof or test run is claimed.
