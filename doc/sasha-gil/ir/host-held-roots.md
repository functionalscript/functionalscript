# Host-held roots: reproduction, ownership model and proposed contract

2026-12-10. Steps H0 to H2 of the host-held roots task: what fails, why,
the ownership model behind it, and the fix proposed.

**Status (2026-12-11).** Sasha approved every recommendation of
[§7](#7-decisions-for-the-owner) (D1 A2, D2, D3, D4 keeping E2, D5 as
revised). Built: B and C in #4496, A in #4497. The contract E1 to E5 is
now in [heap.md, The root table](./heap.md#the-root-table), and the task's
`todo/` is deleted. What stays open moves to L3 (§8): the brackets inside
the export entries, the result in flight at a pending recount in `leave`,
and durable roots taken during a call (D4).
It follows the step 7a inventory of #4462
([`host-boundary-inventory.md`](./host-boundary-inventory.md),
§3.2 and §6), which found the defect.

**Pinned source.** `main` at
[`16451e0206c5`](https://github.com/functionalscript/functionalscript/tree/16451e0206c5936e5e55d507f374c2967f433752)
(#4437), the same pin as #4462. Paths are relative to the repository
root.

**Tags**, as in the inventory: **[src]** read in the source at the pin;
**[run]** a run made for this note at the pin, Node 26.15.0, on the
counting host wrapped by `withIrHeap` with the Heap bracket bound, or on
the bare Heap module; **[prop]** proposed, not approved; **[open]** needs
an owner decision. No run used NaNVM's `.wasm`: the NaNVM host never
calls `any.ir_object` **[src]**, so it does not reach defect A, and its
statements are **[src]** only.

## 1. Summary

The inventory's finding is three defects, not one.

| | Defect | Heaps | Reached today by |
| --- | --- | --- | --- |
| **A** | An IR object the host holds is not a root, so the recount that a depth-0 `recover` runs frees it under the host | both paged heaps | every host that admits with `any.ir_object` and recovers |
| **B** | The release heap's recount traps in `heap.walk_pages` when its sweep frees a page that lies ahead of the walk and joins the run before it | release paged only | A's nested case; also an abandoned nested container with no host involvement at all |
| **C** | The release heap's `root` takes a box that names no IR block; the recount then counts it at an address the heap does not own | release paged only | a host that roots what an export answered, which is a host copy |

So the release-heap trap and the debug-heap use-after-recovery do **not**
share one root cause: A frees the object on both heaps, and B is a
separate fault of the release sweep, which A's nested object happens to
reach first **[run]**.

A fourth finding masks A in practice: the counting host's bracket never
calls `heap.leave`, so after one successful call every later `recover` is
nested and the recount never runs (§2.6). That is a leak, and it belongs
to L3, but every regression proof here must call `leave`, or it passes
for the wrong reason.

The fix proposed is small: the host's retention of an IR value is a
root-table entry, which `heap.md` already planned
([The root table](./heap.md#the-root-table), "The host"), taken at the
admission boundary and given back by the host's release (A); one store in
`insert_run` (B); and `root` refusing a box that is no IR reference
(C). No new table, ABI or collector.

## 2. Reproduction (H0)

Each case runs on a fresh instance of a program compiled with the default
options (`containers` and `functions` on), the counting host, and the
Heap bracket bound. A call is bracketed as a host must bracket it:
`keep` (counting snapshot and `heap.enter`) before, `heap.leave` after a
success, `thrown` and `recover` after a throw. "Fail" is a call of
`thrower('s')`, unrelated to the held object. "Bare" holds the admitted
box as today; "rooted" takes `heap.root` on it after admission, before any
call, keeps the box as a borrow of the entry, and releases with `unroot`
then `any.forget`.

### 2.1 Program-level cases **[run]**

| Case | Steps | Release, bare | Debug, bare | Both heaps, rooted |
| --- | --- | --- | --- | --- |
| S1 plain | admit `{a:1}`; fail; `o.a`; release | read answers garbage (`undefined`), no trap; release traps in `heap.drop` (count of 0) | read traps in `heap.type_of`; release traps | `1`; released |
| S2 nested | admit `{x:1,y:{z:3}}`; fail; `o.y.z`; release | `recover` traps in `heap.walk_pages` (B); then read and release trap | read and release trap | `3`; released |
| S5 thrown | admit; `thrower(o)`; `o.y.z`; release | `recover` traps (B); later traps | read and release trap | `3`; released |
| S6 repeated | admit; fail ×3; `o.y.z`; release; fail | as S2 | as S2 | `3`; released; a fourth fail recovers cleanly |
| S7 callback root | inside a host callback that `callOne` calls: admit, `root`; the callback (a) returns, or (b) throws | (a) `3`; released. (b) `recover` traps (B); use traps in `l1.get`; `unroot` traps (stale handle) | (a) as release. (b) use traps in `heap.type_of`; `unroot` traps | — the root is the S7 row itself |

S7 (b) shows the admit-range rule at work: a root taken while a call is
open has an admit id above that call's mark, so the call's `recover`
revokes it, as [h4.md choice 3](./h4.md#3-root-table) designed for
NaNVM parks. A host that meant that root to outlive the call loses the
value. `runtime-contracts.md` (#4464, §4) predicted this from the source;
this is the run.

### 2.2 Shared children and two owners

Not reachable through today's host surface **[run]**: an export's result
that is an IR object crosses back as a host copy (`id(o)` answers a box of
kind nibble 7, `pickY(o)` one of nibble 7, never the admitted box), and
the program exports no `dup`, so the host can hold neither a second owner
of an admitted block nor a child of one. These become reachable when 7b1
lets results stay IR values. On the bare Heap module **[run]**: a block
with three owners, two of them roots and one a bare `dup`, has a count of
2 after a recount; unrooting and dropping one leaves it at 1 and live;
the last unroot's drop frees it. So one entry is one owned reference, and
a bare `dup` is erased by the recount, on both heaps.

### 2.3 Defect B with no host involvement **[run]**

On the bare Heap module, with no root at all: an array of `0x400` bytes,
then a child block of another class, so on the next page, which the
array's one item names; `enter`, `note_throw`, `recover`.

| Child | Release paged | Debug paged |
| --- | --- | --- |
| newer, holds references (type `0x60`) | traps in `walk_pages` | ok |
| newer, plain (type `0x40`) | ok | ok |
| older, either | ok | ok |

### 2.4 Defect C **[run]**

On the release heap, `heap.root` of a host array's box (`0x7FF6…06`)
answers an entry; the next recount traps in `heap.mark`. Rooting the
host copy that `id(o)` answered (`0x7FF7…12`) answers an entry; the next
recount succeeds and has added 1 to the 32-bit word at address `0x8`,
memory the heap does not own. The debug heap refuses both at `root`.

### 2.5 Where to find the scripts

Scratch scripts, not part of the repository, are in the project's shared
files, `host-held-roots/probe/`: `h0.mjs` (§2.1 S1 to S6), `h0c.mjs` (S7),
`h0heap.mjs` (§2.3), `h0d.mjs` and `h0e.mjs` (§2.4), `h0f.mjs` (§2.2),
`h0g.mjs` (§2.6). The committed regression proofs come with the fix
(§6).

### 2.6 The missing `leave` masks A **[run]**

`withIrHeap` drives `heap.enter` from `keep` and never calls
`heap.leave` ([bracket.mjs](../../../fjs/ir/runtime/heap/bracket.mjs):
"successful export calls need no `leave` here") **[src]**. After one
successful call with no `leave`, a throw and `recover` run at depth 1,
only mark the recount pending, and nothing ever runs it: the bare object
of S2 survives, on both heaps. #4462's reproducer worked only because it
threw in the first call.

## 3. Root causes

**A [src].** `admitHostObjects`
([count/module.mjs](../../../fjs/ir/l0/host/count/module.mjs)) answers
`any.ir_object`'s owned box to the host as is. The recount
([`recountFunctions`](../../../fjs/ir/runtime/heap/module.f.js)) sets
every count to 0, adds 1 per IR root entry (`mark_roots`) and 1 per item
of any block that holds references (`walk(2)`), then releases every block
at 0 (`walk(1)`). It rebuilds counts from roots and edges only, so an
owned reference held anywhere else, a host's bare box or a `dup`, is
invisible and its block is freed.

**B [src].** In the release heap, `free_small` returns a page whose last
block it frees to the runs with `insert_run(page, 1)`. Where the run
before it ends at that page, `linked_run` only grows that run's length;
the page's own record keeps `cls = none` and its run length word (`+0x18`)
as it was, 0 for a class page. The sweep releases a block at 0 with
`release_block`, which frees the block's page first and frees an item
that holds references after it, from its worklist. When that item sits on
the next page and is that page's last block, the next page joins the run
that the current page just started. `walk_pages` had already decided to
step one page on, lands on the joined page, reads `cls = none` and length
0, and traps as "not a page". The debug heap keeps an empty page with its
class ([`taggedFunctions`](../../../fjs/ir/runtime/heap/module.f.js)
`free_small`), so it never joins a run there.

**C [src].** `root` validates with `untaggedRoot`, which checks only that
tag bits 32 to 47 are 0 (the release heap keeps no tag), not that the box
is an IR reference (`isIrRef`: kind nibble 9 to 13). `mark` then writes
the count at the box's address less 8.

## 4. The ownership model (H1)

### 4.1 One admitted value's lifetime **[src]**, with this note's runs

| Stage | Operation | Who owns afterwards | Visible to recount |
| --- | --- | --- | --- |
| Construction | `h.own(v)`: a counting-host cell | the host, in the counting host's cells | no; the counting host's own `keep` / `recover` snapshot covers it |
| Admission | `any.ir_object(b)` consumes the host box, builds IR blocks (outer first, then nested children) | the caller, one owned reference | no |
| Transfer to the host | the box is returned | the host, bare | **no: defect A** |
| Retention (proposed) | `heap.root(b)` moves that reference into the table | the entry | yes, as one count |
| Borrow for a call | the host passes the box; exports borrow their arguments | still the entry | yes |
| Duplication | an IR `dup` inside a call | the frame | only while the frame lives; erased by a recount |
| Abandonment | a throw; frames never run their drops | nobody | the recount reclaims what no root or edge names |
| Recovery | `note_throw`, `thrown`, `recover`: revoke entries with admit id in `mark+1..=at`, then recount at depth 0 | entries outside that range survive | yes |
| Release | `unroot(h)` answers the owned box; `any.forget` drops it | nobody; freed at count 0 | yes, until unrooted |

`park` is the same table without IR validation, for opaque boxes; its
entries are never marked (`irRoot` flag clear). `enter` pushes the admit
counter as a mark; `leave` pops it without revoking; `note_throw`
snapshots `at`; `recover` revokes `mark+1..=at` and recounts at depth 0,
or marks the recount pending for the outermost `leave` (h4.md choice 5).
Revocation exists for NaNVM parks (h4.md choice 3): a parked NaNVM handle
born in the abandoned call dies in NaNVM's own `recover`. For IR roots the
recount alone is what keeps memory safe.

### 4.2 The ten questions

1. **External owner.** Any holder of an owned reference to an IR block
   that is not an IR frame's local or a block's item: the host, and
   constants, which `init` already roots. **[src]** for constants,
   **[prop]** for the host.
2. **Which must be visible to recount.** Every external owner that holds
   its reference across a point where a recount can run: a depth-0
   `recover`, or the outermost `leave` after a pending one. A frame's
   locals never need to be, since the recount runs only when no frame is
   live. **[prop]**
3. **Who registers and removes.** The party that takes the reference
   across the boundary: for admitted arguments, the loader's admission
   (`admitHostObjects`), which roots each IR object it admits before the
   first `enter`; the host's release (`dropAdmitted`) unroots, then
   forgets. For results that stay IR values (7b1, not today), the loader
   roots them before `leave`. **[prop]**
4. **What one root is.** One owned reference: one count. Not one object
   (two entries of one block count 2) and not one owner identity.
   **[run]** (§2.2)
5. **Several owners.** One entry each. A host that wants a second owner
   asks the program for an owned reference (an export that answers it)
   and roots that. **[prop]**
6. **Transfer rather than duplicate.** `root` moves the caller's
   reference into the table and `unroot` moves it out; neither changes
   the count. Passing a rooted box to an export lends it; an export that
   consumed an argument would need the host to unroot first, and none
   does today (exports borrow). **[src]** for root and unroot, **[prop]**
   for the rule.
7. **Nested calls and exceptions.** An entry taken before the outermost
   open call's `enter` survives every `recover` (its admit id is at or
   below every mark). An entry taken while a call is open is revoked if
   that call, or one around it, is abandoned (S7). Today that is the only
   rule; whether a host may commit a durable root from inside a callback
   is decision D4. **[run]**, **[open]**
8. **Release without leak or double drop.** Exactly one `unroot` per
   entry, then one drop of the box it answers. A second `unroot` of the
   same handle traps (stale generation) **[src]**. An entry revoked by a
   `recover` must not be released again: its handle is already stale and
   `unroot` traps, so the host learns loudly **[run]**, S7.
9. **Failures and what remains.** `root` can trap (no free slot, a stale
   box on the debug heap, a non-IR box once C is fixed): the reference is
   still the caller's, so the admission must forget it before rethrowing.
   `ir_object` can fail mid-copy: the partial value is abandoned and
   reclaimed by the next recount (no root was taken). A trap during a call
   leaves the entries made before it intact. `unroot` traps only on a
   stale handle. **[src]**, **[prop]**
10. **Static versus runtime.** The checker already forbids program code
    from calling the bit-level `root` / `unroot` on sealed values
    (h4.md, choice 3). What a host holds is outside the checker, so the
    host's side is enforced at runtime: the debug heap's tags and counts
    trap on a use after free, and `root` refuses non-IR boxes (C). The
    proofs (§6) are the static part. **[src]**

Ordinary reference counting and recovery reachability stay distinct: a
count is what normal-path `dup` / `drop` maintain; reachability is what
the recount recomputes from entries and edges, and the second overrides
the first at each recount.

### 4.3 Durable versus NaNVM compatibility

Durable: the root table itself, `root` / `unroot`, `enter` / `leave` as
the call-depth signal for when a recount is safe, `note_throw` + revoke
for anything parked by an abandoned call, and the recount. NaNVM
compatibility only: `park` of NaNVM handles and the reason revocation
mirrors NaNVM's `free_born(mark+1..=at)`; once no NaNVM handle is parked
(step 7), revocation of IR roots is a policy choice, not a safety need
(D4).

## 5. Proposed fix (H2)

### 5.1 Contract **[prop]**

- **E1.** Each owned reference to an IR block that the host holds across
  a point where a recount can run is exactly one root-table entry.
- **E2.** An entry survives a `recover` when it was taken while no call
  was open; one that `root` takes during a call is that call's, and its
  abandonment revokes it. One that `heap.hold` takes is no call's at any
  depth and outlives every `recover`, until the host unroots it: the host
  takes it for what it keeps past a call that may be abandoned, a kept IR
  function or a result it read (no-Rust 7c2b, D4, on
  [#4515](https://github.com/functionalscript/functionalscript/pull/4515)).
- **E3.** The host passes the box of a live entry as a borrow; it stays
  valid until that entry is unrooted.
- **E4.** `root` takes only a box that names an IR block, on both heaps.
  A host-side value (a counting-host cell, a NaNVM handle) is the host's
  own and needs no entry.
- **E5.** A `dup` is never retention across a recount.

### 5.2 Defect A: alternatives

| | Shape | For | Against |
| --- | --- | --- | --- |
| **A1** | `admitHostObjects` roots each IR object and keeps a box → handles map; `dropAdmitted` finds the handle | no change to callers | a hidden table beside the heap's; one box with two owners needs a multimap; the host's handle is implicit |
| **A2** (recommended) | `admitHostObjects` answers, per value, the box and, for an IR object, its entry's handle; the host passes the box and releases by handle (`dropAdmitted` takes both) | ownership explicit; matches heap.md "a reference crosses to the host as an entry, whose index is the host's handle"; one entry per owner falls out | changes the two helpers' shape and their 3 callers (count proof, arrays proof, benchmark) |
| A3 | `any.ir_object` roots inside Any and answers the handle | the host cannot forget to root | Any takes a Heap root dependency in its export; `ir_object` recurses into itself for nested objects, so it needs a second export; a root taken inside a call would be revoked (E2) |
| A4 | admit nothing; host objects stay host values | no IR retention at all | gives up the IR path for host objects that containers.md OQ1 chose for speed |
| A5 | a separate external-owner table | — | the root table already is that table |

### 5.3 Defect B: alternatives

| | Shape | Cost | Against |
| --- | --- | --- | --- |
| **B1** (recommended) | `insert_run` stores the page's own length at `+0x18` before linking, also when it joins the run before, so every segment start keeps a record the walk can step over | one `store32` per page returned | none found; a page in a run's interior is reached only by a walk that stepped before the join |
| B2 | the sweep keeps emptied pages with their class, as the debug heap does, and a last pass returns them | one more walk per recount | more code; a second walk |
| B3 | the release heap keeps the debug heap's page map | 64 KiB of state and a store per new page | memory on every program for a fault one store fixes |
| B4 | a tracing mark from the roots instead of counting every edge, so the sweep never cascades | a work list | a rewrite of the recount; out of scope |

### 5.4 Defect C

`root` on the release heap checks `isIrRef(b)` as well as the tag bits,
and traps "not a box" otherwise. Cost: a few bit operations per `root`,
which runs at admission and in `init`, not in loops. The debug heap
already refuses (its `check`).

### 5.5 What changes **[prop]**

| File | Change |
| --- | --- |
| `fjs/ir/l0/host/count/module.mjs` | A2: `admitHostObjects` roots, answers `{ box, handle }`; `dropAdmitted` unroots then forgets; forgets the reference if `root` traps |
| `fjs/ir/runtime/heap/module.f.js` | B1: one store in `insert_run`; C: `isIrRef` in the release `root` |
| `fjs/ir/benchmark/proof.mjs` | the new admission shape, and the admitted arguments released (today they are never forgotten) |
| `fjs/ir/from_fast/link/arrays.proof.mjs` | the new admission and release shape |
| `fjs/ir/l0/host/count/proof.mjs` | the new shape, and its `admitHostObjects` / `dropAdmitted` cases rooted and released by handle |

No change to Any, the linker, the checker, the IR or the WASM ABI.
NaNVM is not involved. The cost on the normal path is one `root` and one
`unroot` per admitted object per call, outside the timed region of the
benchmark.

## 6. Regression proofs (H4 plan) **[prop]**

Host proofs, since the effects are memory reuse and traps:

- Heap, `paged.proof.mjs`: B's case (§2.3) recovers on both heaps and the
  freed pages are reused; C's case traps at `root` on both heaps; two
  entries of one block count 2, one released leaves it live, the last
  frees it; a bare `dup` is erased by the recount.
- Counting host, `count/proof.mjs` or a new `host-roots.proof.mjs` beside
  `from_fast/link/roots.proof.mjs`, both heaps, with `leave` after each
  success: S1, S2, S5, S6; a successful call after a recovered failure;
  release of the last owner lets the next allocation of that class reuse
  the block; an abandoned value the program built is reclaimed; a
  constant stays valid across repeated recoveries; S7 (a) survives, and
  S7 (b) as decided in D4.
- Where an outcome is "reused", the proof asserts the address that the
  next allocation answers, not a count.

## 7. Decisions for the owner

| | Question | Recommended | Alternatives |
| --- | --- | --- | --- |
| D1 | How the host holds an admitted value | A2, explicit `{ box, handle }` | A1, A3, A4 |
| D2 | Fix B in this task | yes, as its own PR first (it does not need A) | file it as its own `todo/` |
| D3 | Fix C in this task | yes, with B's PR | file it |
| D4 | A durable root taken during a call (S7 b) | keep today's rule (E2) and document it; decide in L3 / 7b2, where callbacks retain values | a durable flag on the entry that `recover` does not revoke |
| D5 | The counting host's missing `leave` | revised after #4462's D10 (brackets inside the IR export entries, the loader only recovers): leave `withIrHeap` alone and call `heap.leave` directly in the new proofs, until L3 moves the brackets into the exports | add `leave` to `withIrHeap` now (the earlier recommendation; D10 would remove it again) |

Proposed PR order: (1) B and C on the Heap, with their heap proofs;
(2) A and the host proofs, which bracket with `heap.leave` explicitly (D5); (3) the docs and the `todo/` deleted.

## 8. Effect on L3 and step 7b

#4462's decisions (2026-12-10) agree with E1 to E5: D2 (retention past
a call only through a root entry, never a bare `dup`), D4 (a) (root entry
plus explicit release) and D6 (a) (the thrown value as a Heap root). D10
puts `enter` / `leave` inside each IR export entry; then an admission or a
result's root, which the loader takes outside the export, is outside every
call and survives a `recover` under E2 without further rules. D3 (b)'s
per-admission memo makes `f(o, o)` pass one admitted block twice: one
entry still covers it, since both arguments are borrows of it.

One consequence for L3 **[prop]**: with `leave` inside the export, a
pending recount runs in that `leave` while the export's result is still
in a WASM local, owned by nobody the recount can see. The emitted entry
must root the result before `leave` (and the loader take that entry), or
run the pending recount only after the result is handed over.


- **L3.** The recount is safe only when no IR frame is live **and** every
  external owner is an entry. This note supplies the second half for
  admitted arguments. L3 still owns: the bracket discipline (§2.6), the
  outermost `leave` after a nested `recover` (results held bare would be
  freed there, as `paged.proof.mjs`'s `nested` case shows for a block
  made in a call that returned), the counting host's unbracketed host to
  IR callbacks, and D4.
- **7b1.** When results stay IR values, the loader roots a result before
  `leave` (E1); the NaNVM host avoids this today by reading a callback's
  result before `leave` **[src]**.
- **7b2.** A host-retained IR function is an entry under E1; whether one
  can be committed inside a callback is D4.
- **7b3.** The thrown value's root is taken after `note_throw`, so it
  survives revocation **[src]**; with A fixed it is one more entry under
  E1.

## 9. Coordination

#4463 (runtime composition) is a plan with no code yet; this fix touches
`heap/module.f.js` (two small changes), the counting host and
`bracket.mjs`. E1 to E5 are a Heap obligation that #4463's component
contract should list for Heap's provided interface. #4464's R1
(durable versus revocable retention) is D4. #4452 (not touched) found
that a trap while a linear token is open leaves it open: the same class
as A, for linear resources rather than IR blocks; it is not fixed here.
