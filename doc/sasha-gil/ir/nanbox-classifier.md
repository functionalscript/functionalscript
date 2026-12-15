# N3: Classifier agreement and next gates

Pinned runtime: main 227c2fc656bffd2d77a6eb8ad764207c7bf624ec.
Companion: nanbox-formal.md. V1 #4488 merged on 2026-12-14
(main b8e4c92eadffb2c5e03dc5e7ec8a4c96262cf0bf). The N3 analysis
below remains pinned to the earlier runtime revision.

## Agreement on the physical envelopes

Recomputed the 90 cubes, 4005 pair conflicts and total cardinality
18443898577076944903 using independent JavaScript BigInt arithmetic.
Symbolically evaluated the plain Any.kind tree on each cube by
checking whether its fixed bits imply or contradict each mask test.
89 cubes reach the expected kind without splitting. StaticString
requires splitting on address bit 3: when set, the broad bits 3:2
test returns String; otherwise the static mask returns String.
Both cases therefore agree by inspection. This is not an executable
test of the IR module or checked reference hooks.

Finite Number cubes contradict the all-one exponent; nonfinite
singletons satisfy TAG8. BigInt fixes bit 0. Dynamic reference
cubes fix the reference test and nibble; selected provider pairs
map 4..8 to themselves and 9..D to 4..8. All short patterns fix
a nonzero bit among 3:2 and exclude earlier branches. The four
scalar constants reach scalarKind with the intended low tag.
Restrict the domain to the selected provider set: no-heap excludes
static and IR references; heap variants include only their pairs.
Checked variants additionally validate references; agreement on live
tokens is conditional on provider contracts. Do not optimize away
these checks merely because the returned kind is predictable.

StaticString illustrates why a decision-tree branch is not a
physical refinement: the broad short test in Any.kind can also
accept static addresses with bit 3 set. Logical String narrowing
is sound on valid Any; short field projection requires the exact
physical variant. No raw-word validation follows.

## Alternatives

D1: generate a decision tree from labeled envelopes. A flat list
of 90 cubes is a poor runtime baseline; factor common tests, group
equal logical labels, eliminate tests implied by the path, and
permit arbitrary behavior outside the valid domain only for a
pure discriminator on a valid typed input. Compile-time complexity
and code size must be bounded. A general optimal tree search is
not required.

D2: retain a hand-written pure classifier and check agreement.
Use a restricted decision language of mask equality, integer
range tests, branches and constant labels, or recognize the same
subset of existing IR. For each envelope intersect with each path;
a reachable wrong-label leaf is a counterexample. Unsupported
operations or budget exhaustion refuse certification. No general
program equivalence claim. Effectful checked hooks remain separate.
Do not add a parallel public descriptor DSL merely to certify
the current implementation.

D3: derive a tree with declarative hints (preferred tests/order).
Hints affect cost only; verify the resulting tree exactly as D1.
Defer hints until measured evidence shows a need.

Current Any already builds nibbleKind and irRefOf from holds.pairs.
This is a useful migration control: selected implementations
contribute finite physical alternatives and logical labels; a
composition helper groups them without learning private fields.
The current Number-first tree has at most two mask comparisons
for Number, then bit0, reference, short and static tests, followed
by scalarKind or a nibble chain. These are source-level tests,
not measured WASM instructions. D1 naive 90-test upper bound is
not a fair comparison to an optimized generator. No generated
tree benchmark or WAT measurement has been performed.

Prefer D1 for independent small protocol sums, D2 as a migration
control for existing Any, D3 only if needed. Do not require D2
certification infrastructure for V2 if ordinary match suffices.

## Minimal composition contract

Each selected implementation contributes nominal payload identity,
carrier, conservative envelope and logical alternative label.
The compiler derives envelopes from checked definitions where
possible. A composition root checks equal carrier and disjointness,
then derives or certifies a pure discriminator. Resource operations
are separate typed provider contracts. Private layout knowledge
does not confer introduction authority. Recompose on provider
selection; do not promise dynamic ABI replacement. Start with
independent PacketA/B before Any. A reference classifier may group
different resource domains into one logical label; ownership dispatch
must still distinguish those domains. No new generic linker required.

## Next gates and stop rules

N3b: implement a small independent classifier synthesis experiment
outside production runtime; compare factored tests and worst-case
path depth to the existing tree, prove agreement by cube splitting.
Record code size only when actually lowered. If a simple generator
suffices, do not add optimization hints or general solver.

N4: trace actual IR-to-host and host-to-IR crossings for short
bigint, static string, heap string, arrays and functions; record
provider selection, conversions, ownership and failure boundaries.
Rust ABI and JS counting host differ; do not infer a defect without
a reachable path. Coordinate with existing no-Rust work.

V1 review follow-up: #4488 is merged; its implementation is available
at the merge revision above. An independent audit of proof coverage,
brand authority, evaluation order, layouts, carrier paths and measured
WAT/WASM remains separate from this N3 analysis; no such audit is
claimed here.
V2: independent encoded protocol and short bigint sign split;
existing match first, no general predicate refinement.
V3: independent opaque PacketA/B composition; reject incompatible
provider/carrier; only then try Any.
V4: compare opaque sealed OptionalFile against general owned sums,
with independent owned-checker negatives.
V5: typed storage provider and actual recovery audit, preserve R1-R5.
Code gates beyond V1 require owner approval; documentation and
independent analysis can proceed. Stop at reduced design if adequate.

N3a, design comparison and N3b empirical synthesis are recorded.
N4 source audit is recorded below; executable follow-up obligations remain.
No repository CI, proof coverage or executable runtime validation
is claimed by these experiments. No merge or Codex branch changes.


## N3b: executed synthesis experiment

Independent Python integer experiment, using the 90 transcribed N2
cubes, not repository code. Two greedy tree generators:
B tests individual bits; M also considers mask equality tests
formed from common fixed bits of pairs of cubes with the same label.
For cubes (m,v), (n,w), the candidate mask is
p = m & n & ~(v XOR w), value v & p; include self pairs.
At each node recompute candidates from restricted cubes.

Exact restriction by a mask equality: if fixed bits conflict,
send the cube to false. Otherwise true fixes all mask bits;
false is a disjoint union obtained by fixing the first differing
previously free mask bit, in ascending bit order, with preceding
bits equal to the test. Single-bit restriction is the special case.
A leaf is allowed when all remaining cubes share a label.
Score candidates lexicographically by maximum child label count,
sum of child label counts, maximum child cube count, sum of child
cube counts. B breaks ties by descending bit index; M by ascending
numeric mask then value. B excludes tests that duplicate every
cube into both branches; M excludes tests that retain every label
on both branches. Empty branches are not selected. M may refuse
some otherwise separable inputs; this is not a complete solver.
Verify recursively by exact restriction and assert each leaf has
only its returned label. Outside the input envelope unspecified.

| Input | Cubes | B nodes / max depth | M nodes / max depth |
| --- | ---: | ---: | ---: |
| Combined IR envelope | 90 | 100 / 17 | 18 / 9 |
| Host-only envelope | 84 | 141 / 17 | 12 / 5 |
| Independent protocol A/B top nibble | 2 | 1 / 1 | 1 / 1 |

Host-only here removes five IR reference cubes and static String,
retaining short bigint; it is NOT the Rust acceptance contract.
All six generated trees passed symbolic leaf agreement. Three
shuffles of combined input (Python Random seeds 0,1,2) reproduced
M's 18/9 metrics and passed agreement. This checks transcribed
envelopes, not actual constructors or checked provider effects.

The experiment supports D1 feasibility, not superiority over current
Any.kind. The latter uses at most seven source-level mask tests
before scalar/nibble dispatch (depending on path); nibble dispatch
cost depends on selected implementation and lowering. A tree node
is not a WASM instruction; masks, constants, branches, shared
subexpressions and label dispatch have different costs. No actual
WAT/WASM or weighted workload comparison. Do not replace current
classifier on this evidence alone.

Next: bound candidate enumeration and cube splitting, reject
overlapping different-label envelopes before synthesis, compare
factored/DAG lowering only if V2 exposes a need. No new optimizer
or hints required for the two-alternative protocol witness.
N3b is an independent mathematical prototype, not production
implementation. No repository tests run; Python script was
temporary and the reproduction algorithm is recorded above.
N4 source audit follows below.


## N3b independent reproduction (2026-12-14)

A fresh Python execution reproduced all six node/depth results above.
Use the executable N2 cube inventory, attaching logical labels:
Number for finite and nonfinite numbers, Boolean for true/false,
Undefined and Null for their singletons, String for short/static
strings, BigInt for short bigint, and String/BigInt/Array/Object/Function
for reference nibbles 4..8 and 9..D respectively.

The following is the executed synthesis core (formatting expanded).
Input cubes are triples (mask, value, label).

```python
def split(cs, p, q):
    a, b = [], []
    for m, v, label in cs:
        if (v ^ q) & m & p:
            b.append((m, v, label))
            continue
        free = p & ~m
        while free:
            bit = free & -free
            free ^= bit
            b.append((m | bit, v | ((q ^ bit) & bit), label))
            m |= bit
            v |= q & bit
        a.append((m, v, label))
    return a, b

def labels(cs):
    return {label for m, v, label in cs}

def tree(cs, mode):
    ls = labels(cs)
    if len(ls) == 1:
        return next(iter(ls))
    candidates = {(1 << i, 1 << i) for i in range(64)}
    if mode == 'M':
        for m, v, label in cs:
            for n, w, other in cs:
                if label == other:
                    p = m & n & ~(v ^ w)
                    candidates.add((p, v & p))
    best = None
    for p, q in candidates:
        a, b = split(cs, p, q)
        if not a or not b:
            continue
        x, y = len(labels(a)), len(labels(b))
        if mode == 'M' and x == y == len(ls):
            continue
        if mode == 'B' and len(a) == len(b) == len(cs):
            continue
        score = (max(x, y), x + y, max(len(a), len(b)),
                 len(a) + len(b), -p if mode == 'B' else p, q)
        if best is None or score < best[0]:
            best = (score, p, q, a, b)
    assert best
    _, p, q, a, b = best
    return p, q, tree(a, mode), tree(b, mode)

def verify(cs, t):
    if isinstance(t, str):
        assert labels(cs) == {t}
        return 0, 0
    p, q, x, y = t
    a, b = split(cs, p, q)
    n, d = verify(a, x)
    m, e = verify(b, y)
    return 1 + n + m, 1 + max(d, e)
```

Run verify(cs, tree(cs, mode)) for B and M on the combined inventory,
the inventory without IR references and static String, and the two
top-nibble cubes A and B. The results were 100/17, 18/9, 141/17,
12/5, 1/1, 1/1 respectively. The verifier shares the exact restriction
primitive with synthesis; it is not an independently implemented
oracle. The reproduction also checked all 4005 pair intersections
and the N2 cardinality. No repository runtime was executed.

N4 is a separate source audit, not a prerequisite for these finite
mathematical results. Do not infer compatibility of actual provider
crossings from classifier agreement. No new IR type form or production
classifier replacement is proposed here.


## N4 preliminary crossing audit (2026-12-14)

Source inspection of integration/ir, not an executed runtime proof.
The branch is moving; these observations are not a complete pinned
snapshot. Host source blob c68440a2ae33a5776644bacc546fd14852791010
(fjs/ir/host/js/module.mjs), linker source blob
0aaf7f77ba5af023f5e47beadcb361ed41b70b8d
(fjs/ir/from_fast/link/module.f.js).

Historical crossing.md describes H3c, not the current full heap
configuration. Current Any hostKinds selects host functions alone
for the full heap path. Do not confuse the combined N2 envelope with
the admitted domain of every linked configuration.

Observed contracts:
- Any kind, dup/drop, same and root_constant are distinct operations.
  Dynamic heap references route through Heap; final drop releases
  held resources before freeing. Static strings are not counted.
- deepAdmitOf passes immediate strings/bigints through, copies long
  strings into IR memory, and uses big_alloc / limb writes / big_finish
  for long bigints when the exports are available.
- Containers use builders, memoize completed objects within one
  admission pass, duplicate repeated references and refuse cycles.
  Explicit catch paths release partial builders and prior batch owners.
  This observation is not a proof of cleanup at every failure point.
- admitHostObjects roots admitted IR values; a failed root acquisition
  has a batch cleanup path. dropAdmitted returns the root's owner
  for release.
- irFunctionOwnerIn checks instance identity and live scope/handle
  before duplicating a returned IR function. keepFunction extends
  lifetime with a persistent root and pins reachable host references.
  endScope and release revoke access and release held resources.
- entered records entry depth and recovers to that depth on failure;
  pending thrown values have a separate ownership transfer.
- Linker host-only exports and bracketed entries are distinct.

Design implication: distinguish static representation compatibility,
resource-domain compatibility and semantic conversion. An authorized
composition-private bridge for B should preserve the carrier and
ownership obligations; it must not implicitly implement cross-instance
admission, allocation, graph copying or exception recovery. Resource
identity is not merely nominal type identity or equality of bits.
The existing host function protocol is a concrete future resource
contract witness for C, not a requirement to enlarge B.

Remaining audit: pin a coherent source revision, trace extraction and
all admission failure edges, inspect selected provider configurations
and associated proofs, reconcile host codec acceptance with N2.
No runtime changes, no tests executed, no claim of exhaustive audit.


## N4: pinned boundary audit and disposition (2026-12-14)

Audit revision: [integration snapshot e943c732](https://github.com/functionalscript/functionalscript/tree/e943c732112ea668d9a1ac3d12911aed6b9fb8c3).
This supersedes the moving-source observations above. Host blob
c68440a2ae33a5776644bacc546fd14852791010; linker blob
58204c806c216a96900ddfaa49da9472a4764617; Any blob
19bd1559a864e98b0bf2cea0aa08b7e8d3d21550.
Source audit, not an executed proof or exhaustive fault-injection campaign.

| Crossing | Representation / identity | Ownership |
| --- | --- | --- |
| Immediate string / bigint | Host codec word passes through | No heap owner |
| Long string | UTF-16 units copied into selected IR memory | New IR allocation |
| Long bigint | Magnitude limbs copied low first; sign finalized separately | New IR allocation |
| Static string extraction | Read module data through units/length | No counted allocation |
| Array/object admission | Builder; repeated completed object duplicated, cycles refused | Builder takes items; completed value owned |
| Array/object extraction | Memo by normalized bits; properties defined rather than assigned | Each raw item/key owner forgotten in finally |
| Function extraction | Memoized JS wrapper, scoped to originating instance | Borrow; persistent keep uses root and pins |
| Same-instance function return | Instance and live scope/handle checked | Dup of original owner |
| Host callback return | Reuse borrowed container/host identity where recorded; otherwise admit | New owner, not merely a kind refinement |
| Pending IR throw | take_thrown transfers value; readThrown extracts | Drop unless result reaches a function, in which case held scope remains |

The selected full-heap Any admits only host function references
(hostKinds = [[8n, 8n]]) alongside selected IR heap alternatives.
The no-heap plain kind reads tag bits; checked kind calls Ref.kind_ref.
Checked heap dispatch also calls Heap.type_of. The Any proofs inspect
these differences in emitted WAT and check hook signatures. Host proofs
include dead/forged reference refusal, builder misuse, throw/recover,
and admission/root release. These are source-inspected proof cases,
not tests executed in this audit. The combined N2 envelope is a
mathematical inventory, not a validator for every configuration.
Noncanonical NaN recognition, negative short-bigint zero, broad
short-string tags and scalar fallback illustrate why recognition
must not be treated as constructor validity. Reference shape does
not authenticate a live allocation or its instance.

### Failure boundaries and follow-up witnesses

Explicit cleanup exists for recursive item/key reads, recursive
admission refusal, prior completed batch values, root acquisition
failure in admitHostObjects, and callback scope exit. entered
records depth and invokes recover_to after caught returns.
The following are residual proof obligations, not established bugs:

- F1: after string or bigint allocation, force a units/limbs accessor,
  memory write or finish failure; establish which owner is released
  by the caller or recovery, including admission outside a bracket.
- F2: array/object push and seal failures: establish consumption on
  failure and cleanup of the just-admitted item/key and builder.
  Seal is outside the local builder catch.
- F3: fallback admission uses map rather than the deep batch cleanup;
  test partial failure with an actually supported fallback configuration.
- F4: result extraction registers a hold/pins before readAny;
  establish rollback or caller drop on extraction failure, including
  failure during reached/pin. Also test borrowed function rooting
  after argument admission and before the call's finally.
- F5: caught itself can fail before recover_to; establish reachable
  exception/recovery behavior, not arbitrary hostile export behavior.
- F6: verify scope revocation and root/pin balance on repeated reads,
  kept functions, thrown functions and foreign-instance wrappers.
  Foreign instance is not eligible for same-instance bit reuse;
  do not infer that every foreign wrapper is rejected as a host function.

For each witness record selected provider configuration, reachable
entry, failure point, owner before/after, root and pin balance.
Distinguish contract-respecting runtime failures from malformed
or hostile WASM exports. Do not expand the trusted ABI contract
merely to make arbitrary injected failures pass.

### N4 conclusion

The source-level crossing investigation is complete for the pinned
JS host paths above. Executable failure-edge verification and an
exhaustive host codec acceptance audit remain separate follow-ups;
N4 does not certify runtime soundness. Static representation
composition must not perform semantic admission, allocate, copy
graphs, transfer between instances, or recover exceptions. Equal
carrier and nominal identity are insufficient for resource-domain
compatibility. The bridge experiment can proceed on independent
pure packets; managed resources need a separate witness and
contract. No production change or new checker rule follows from N4.
