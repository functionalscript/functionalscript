## A heap in the IR: the bump arena first

**Priority:** P2
**Status:** wip — design proposed ([heap.md](../../../doc/sasha-gil/ir/heap.md)); the owner took the review's five choices and the arena counted in debug builds only (2026-11-26), memory as an interface of instructions (2026-11-27), and the six choices of the first client, long strings ([long-strings.md](../../../doc/sasha-gil/ir/long-strings.md), 2026-11-27)

### Problem

**Original problem (pre-H3d):** the runtime written in the IR had Any and
short strings, and no heap, so every object still lived in NaNVM, and
every reference still cost import calls: `dup_ref`, `drop_ref` and the
container imports
([benchmark.md](../../../doc/sasha-gil/ir/benchmark.md#after-the-inline-reference-kind-d1)).

**Now (after H4e):** the heap is linked by default (release `paged`;
`checkedPaged` under `debug` / `checkedKind`; `paged: false` keeps the
arenas). Long IR-string references use
Heap `dup` / `drop` / `free` and no longer pay those L0 ref calls on the
IR path
([benchmark.md, After H3d](../../../doc/sasha-gil/ir/benchmark.md#after-h3d-linked-ir-heap)).
Containers, functions, and NaNVM-backed strings still live in NaNVM.
H4 (roots, tags, `recover` recount, and paged size classes,
[h4.md](../../../doc/sasha-gil/ir/h4.md)) is done through H4e, which
roots the program's constants and makes the paged heap the default.

### Proposal

A Heap runtime module written in the IR, in variants behind one interface,
as String's are ([short-strings.md](./short-strings.md)). First the bump
arena: in a release build it neither counts nor frees, and in a debug build
it counts in a header and traps on misuse. Memory enters the IR as a
`Memory` interface that the emitter writes as instructions. Full note:
[`doc/sasha-gil/ir/heap.md`](../../../doc/sasha-gil/ir/heap.md).

### Tasks

- [x] Design note and this `todo/`, the claim
- [ ] Owner approval of the design, and answers to its open questions
      (memory, the five choices, how a build asks for debug and the
      first client answered; a trap for misuse still open)
- [x] **H1** — `Memory`: loads and stores of 8 to 64 bits, `size` and `grow`;
      the emitter writes them as instructions and imports the loader's
      memory, and an effect of their own keeps their calls in place: L0's
      `Memory` says `instructions`, the checker takes only it or a part of
      it as such, and proofs show that the passes keep each of its calls
      where it was; the effect's inference comes with the first pass that
      moves calls
- [x] **H2a** — A trap on misuse, `misuse(reason)`, that the checker does
      not count as failing, as the card on a trap for misuse recommends
      (2026-11-27; the owner's answer is still open), so Any's `kind` no
      longer fails
- [x] **H2b** — Flow refinement's rule 2: a branch on `lt`, `le` or `eq` of
      two integers, or on its negation, narrows a local, and the emitter
      reads it in the narrower word, so the arena's pointer arithmetic
      needs no masks (2026-11-27, the card's recommended option; the
      owner's answer is still open). Keep as shipped; formal rules below
- [x] **H2b formal rules** — Lattice, sound transfer, and conservative
      joins/loops for comparison-narrowing, written so the checker can be
      checked against them; not a redesign of shipped H2b
      ([comparison-refinement.md](../../../doc/sasha-gil/ir/comparison-refinement.md);
      docs/spec alongside H3, 2026-11-28)
- [x] **H2b transfer model** — Executable FunctionalScript lattice +
      transfer beside the checker (`fjs/ir/check/refinement`), proofs vs
      `compared` / join-loop conservatism; not a redesign of shipped H2b
- [x] **H2c** — The Heap interface and the release arena, `module`, under
      `fjs/ir/runtime/heap`, in the IR's eDSL, with a plain FunctionalScript
      model and a host proof that runs both on the same seeded sequences
- [x] **H2d** — The debug arena, `counted`: the header, the size word before
      it, the traps on misuse and `live()`, proven against the model's map
      from offset to block; `free` also traps on a live block and on a
      second `free`, which it marks in the size word; a bitmap of block
      starts, through a directory of pages, makes every address where no
      block starts trap
- [x] **H3 note** — [long-strings.md](../../../doc/sasha-gil/ir/long-strings.md):
      long strings are the first client, and NaNVM holds no reference into
      the IR heap, since a long IR string is copied into a NaNVM string
      wherever it crosses; the root table waits for H4 (the owner chose A
      on each of the six choices, 2026-11-27)
- [x] **H3a** — IR references in Any: kind nibble 9, and hooks that send an
      IR reference to the Heap's `dup`, `drop` and `free`, in `withHeap`
      and, for debug, `checkedWithHeap`, which asks the debug arena's new
      `type_of`; no program links them before H3d
- [x] **H3b** — Long strings in the IR: String's `concat`, `substring`,
      `length` and `unit` over blocks of a length and 16-bit units, in
      `withHeap` of `runtime/string/heap.f.js`; the Heap's `alloc` counts
      new, so a `seal` of its result makes the block's one owner, a short
      box is sealed from bits that hold no address, and NaNVM's
      `make_string` reads any bytes of the memory (the owner's choices,
      2026-11-28); a FunctionalScript model of the forms is proved
      against the IR on both arenas and on NaNVM
- [x] **H3c** — The crossing: a long IR string that crosses into NaNVM
      becomes a NaNVM string, and the IR drops its reference; plan and
      handoff: [crossing.md](../../../doc/sasha-gil/ir/crossing.md)
- [x] **H3d** — The heap linked, the release arena by default and
      `counted` under `debug`, and measured against today's long path
      (emit B at `e9b5f88e03`: `shortOps` ~4× / 0 L0, `repeat` ~1.6× /
      0 L0, `longArray` ~1.2×; heap wins, no keep-off card, rope not
      indicated —
      [benchmark.md, After H3d](../../../doc/sasha-gil/ir/benchmark.md#after-h3d-linked-ir-heap))
- [x] **H3e** — benchmark.md's H3d rows, and what those numbers change in
      [long-strings.md](../../../doc/sasha-gil/ir/long-strings.md),
      [heap.md](../../../doc/sasha-gil/ir/heap.md) and this `todo/`
- [x] **H4 note** — Design with owner choices:
      [h4.md](../../../doc/sasha-gil/ir/h4.md) (paged size classes, region
      walk, root table, recount `recover`, debug/test box tag; coding
      stack H4a–H4d). Owner chose A on each of six choices, 2026-11-28
- [x] **H4a** — Region record, roots and `park` on the arena, and the
      host's `enter`/`leave`/`note_throw`/`recover` brackets, per
      [h4.md](../../../doc/sasha-gil/ir/h4.md)
      ([#4200](https://github.com/functionalscript/functionalscript/pull/4200),
      2026-12-02)
- [x] **H4b** — `paged` in [`runtime/heap`](../runtime/heap/module.f.js),
      with its [model](../runtime/heap/model/paged/module.f.js) and
      [host proof](../runtime/heap/paged.proof.mjs): 64 KiB pages of 40 size
      classes, each page's record in its own first 48 bytes (found by
      clearing an address's low 16 bits, so no side table), a block above
      8 KiB in a run of whole pages, and every page that holds no block in
      one list of runs in address order, first fit from a run's end, joined
      with its neighbours, which both classes and large blocks take from;
      the memory grows by a chunk of 16 pages as the arenas' does, not by
      half the heap. Counts in release, reuses freed blocks; no build links
      it yet (release default waits for H4d's measure, debug for tags)
- [x] **H4c** — The paged heap's recount from the roots: `recover` once no
      call is left, and a `leave` where a nested `recover` left the mark
      pending, zero every count, add 1 for each slot that `root` filled
      (a flag in the slot's generation word tells `root` from `park`), and
      free each block still at 0 in address order through `free`, so pages
      and runs end as a program's own `free`s leave them. Model `recount`
      and the host proof's seeded runs agree, with caught throws among the
      steps. No kind of block holds a reference yet, so the recount follows
      no field; the arenas' `recover` is unchanged, and the debug arena gets
      no recount-as-checker yet
- [x] **Roots for constants** — Before a program links `paged`, every
      constant that holds an IR object must be a root, or the recount frees
      it ([heap.md](../../../doc/sasha-gil/ir/heap.md#a-caught-throw)).
      H4e, part 1: `rootConstants` wraps each program constant of `any`
      that may hold a string, so that `init` hands its value to Any's
      `root_constant`, which roots a long IR string in the Heap's table
      once and leaves every other value alone; a host proof
      (`from_fast/link/roots.proof.mjs`) reads such a constant back after
      a caught throw on the debug paged heap, which traps without the root
- [x] **H4d, part 1: boxes and tokens** — `alloc` answers a `u(48)`
      token, address and tag; `dup`, `drop`, `free`, `type_of` and the new
      `check` take the box, kind bits and all, and `check` answers the
      address for a read (release: a mask, inlined; debug arena: tag 0 and
      a live block). The checker lets a `u(48)` new owner take a tag in
      bits 48 to 63 (`ownerBits`), so `or(IR_STRING, Heap.alloc(…))` still
      seals and a `u(64)` new owner's rule is unchanged. String reads go
      through `check`; Any's hooks hand the Heap the box; checked Any's
      canonical-box test admits bits 32 to 47. Every heap keeps tag 0
- [x] **H4d, part 2: tags** — `checkedPaged`, the debug paged heap: a
      16-bit tag in each header's bits 48 to 63, in `alloc`'s token, moved
      on by every `free` (the recount's sweep included) and retired at the
      last; `dup`, `drop`, `free`, `check`, `type_of`, `root` and the
      recount's `mark` trap on a stale tag or an address where no block
      starts; an empty page stays with its class and a freed large
      block's pages are never reused; `live` and `type_of` as the debug
      arena's. The crossing copy reads through the linked `heap.check`,
      which `linkHeap` now always keeps. No pipeline links it yet: the
      debug default moves with part 3, after constants are rooted
- [x] **H4d, part 3: measure** — `lower`'s runtime takes `paged: true`
      to link `paged` (release) or `checkedPaged` (debug) in place of
      the arenas; the benchmark runner takes `paged`. Paged makes
      `repeat` about 9–12× faster and no program slower
      ([benchmark.md, After H4d](../../../doc/sasha-gil/ir/benchmark.md#after-h4d-paged-heap-opt-in))
- [x] **H4e: paged by default** — root the program's constants first
      (a recount frees unrooted IR blocks; part 1), then `paged` is the
      release default and `checkedPaged` the debug default (part 2);
      `paged: false` links the arenas, and the benchmark runner's
      `arena` argument does so
      ([long-strings.md, choice 3](../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap))

### Related

- [type-system.md, The floor](../../../doc/sasha-gil/ir/type-system.md#the-floor-state-lives-in-one-module):
  the state lives in one module, Heap
- [runtime-in-ir.md](../../../doc/sasha-gil/ir/runtime-in-ir.md): Any in the
  IR, and the order in which the rest moves
- [#4144](https://github.com/functionalscript/functionalscript/pull/4144):
  the debug-variant pattern this follows
- [line-heap.md](./line-heap.md): the third variant, an experiment
- [recover-by-exceptions.md](./recover-by-exceptions.md): the other way to
  recover a caught throw, an experiment
- [long-strings.md](../../../doc/sasha-gil/ir/long-strings.md): H3, the
  first client
- [comparison-refinement.md](../../../doc/sasha-gil/ir/comparison-refinement.md):
  formal H2b rules (lattice, transfer, joins/loops); executable model in
  [`check/refinement`](../check/refinement/module.f.js)
- [one-byte-strings.md](./one-byte-strings.md): long strings of 8-bit
  units, a String variant of their own, an experiment
- [addressless-code-units.md](./addressless-code-units.md) /
  [addressless.md](../../../doc/sasha-gil/ir/addressless.md): close the
  16-bit `addressless` trust hole after H3 measure (not a blocker for
  H3c–H3e; before checker-refinement coding)
