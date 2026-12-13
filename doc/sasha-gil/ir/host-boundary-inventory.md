# Host boundary inventory (no-Rust step 7a)

2026-12-10. Investigation and proposed contracts only: nothing here is
decided, and no code changes with it. Step 7a of the
[no-Rust roadmap](./no-rust.md#retire-nanvm-from-default-programs-step-7),
read beside the programming plan of #4453
([`no-rust-programming.md`](https://github.com/functionalscript/functionalscript/blob/29185fbe/doc/sasha-gil/ir/no-rust-programming.md),
read at its revision `29185fbe`).

**Pinned source.** Every source reference is to `main` at
[`16451e0206c5`](https://github.com/functionalscript/functionalscript/tree/16451e0206c5936e5e55d507f374c2967f433752)
(#4437). Paths below are relative to the repository root; `:N` is a line
at that revision.

**What each statement rests on.** Each finding carries one tag:

| Tag | Meaning |
| --- | --- |
| **[src]** | Implemented behavior, read in the source at the pin |
| **[run]** | Verified by a run made for this note, at the pin, on the counting host, Node 26.15.0 (see [Runs](#runs)) |
| **[hist]** | A design note's earlier decision or plan, which the source may or may not follow |
| **[prop]** | A contract this note proposes; not approved |
| **[open]** | Unresolved; needs an owner decision or a further run |

No run in this note used NaNVM's `.wasm`: the Rust target was not built
in this environment, so every statement about the NaNVM host
(`fjs/ir/l0/host/nanvm/module.mjs`)
is **[src]** only.

## 1. Summary

1. **The declared budget still holds [run].** `fjs/ir/benchmark/proof.mjs`
   passes at the pin, both `budget` and `functions`. `callMany` is the
   only non-empty default row: `begin_array`, `call`, `dup_ref`,
   `drop_ref`, `push`, `seal`. The budget excludes admission (the proof
   sets `phase = null` around `admitHostObjects`) and result release.
2. **Observed is not declared [run].** Every emitted program module
   declares the same 54 imports, 36 of `fjs:l0` (memory, table,
   `data_base`, `table_base` and 32 functions) and 18 of `fjs:l1-native`, whatever it calls. An
   empty observed row is no evidence of standalone instantiation.
3. **Host values held by the host are not roots (defect) [run].** A
   plain object admitted at entry by `any.ir_object` is an owned IR
   object that only the host holds. The recount after a caught throw does
   not see it. On the release paged heap, a recount with such a nested
   object traps inside `heap.walk_pages`; on the debug paged heap the
   recount frees it and the host's next use or `any.forget` traps. Rooting
   the outer object with `heap.root` before the call removes both. The
   design said the host holds IR references as root-table entries
   ([heap.md, The root table](./heap.md#the-root-table), "The host")
   **[hist]**; that is not built. Filed as host-held-roots and fixed
   since ([host-held-roots.md](./host-held-roots.md)).
4. **Admission is partial [src][run].** At entry only plain objects become
   IR values, recursively through nested plain objects. Host arrays,
   functions, long strings and long bigints stay host cells for the whole
   call; long host bigints are copied into the IR on each use.
5. **Identity across admissions is not kept [run].** `same(o, o)` with
   one JavaScript object passed as both arguments answers `false` (JS:
   `true`), since each argument is copied separately. The same array or
   function passed twice answers `true`, through `same_ref` on host
   cells. An IR closure that a constant holds crosses to the same copy
   each time.
6. **Retained callbacks live outside the IR heap today [run].** An IR
   function that the host keeps after the export returns is NaNVM's copy:
   `make_function` of the `cross.code.*` entry and a crossed frame. Calls
   after the export, and after a later recover, work, because the copy
   holds no IR reference. Without NaNVM, a retained IR function needs a
   host-held root and an explicit release.
7. **Module functions used as values still build their empty frame in
   NaNVM [run].** The lowering's shared function constants call
   `Containers.begin_array(0)` and `seal`
   (`fjs/ir/from_fast/module.f.js:2160-2167`). A program with one calls
   `begin_array`, `seal`, `length`, `dup_ref` and `drop_ref` during
   `init`. The init budget is empty only because no benchmark program has
   such a constant.
8. **Brackets are paired differently by each host [src][run].** The
   counting host's `withIrHeap` calls `heap.enter` at `keep` and never
   `heap.leave`; it does not bracket a host callback's call into IR code.
   The NaNVM host brackets each call of a NaNVM function from JavaScript
   with both heaps' `enter`, `leave` and `recover`. A throw from IR code
   that a host callback catches is noted (`note_throw`) but never
   recovered on the counting host.
9. **No IR code catches [src].** FunctionalScript has no `try` / `catch`
   in `.f.js`, so the IR never reads a thrown value. A thrown value only
   travels from the `throw` to the host that takes it. Catching and
   rethrowing happen only in host JavaScript.
10. **Recommended smallest host-call contract [prop]:** pass the
    arguments as the IR array the lowering already builds, borrowed for
    the call, and let the host read it only through exported runtime
    functions (option B in [§4](#4-host-calls-without-nanvm-argument-arrays)).
    The result is owned by the IR after the host's admission.

## 2. Boundary inventory matrix

Producer → consumer. "Host" is the JavaScript loader or host; "IR" is the
linked program with its runtime modules. Ownership words follow
[L0 design §10](../wasm/l0-design.md#10-lifetime-reference-counting-borrowed-arguments-owned-results):
borrowed (the callee must not drop), owned (the receiver drops), copied
(a new value of the other side), transferred (owner moves).

| # | Boundary | Producer → consumer | Representation on each side | ABI / import names | Arguments | Result | Release on normal path | Release on failure | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | Export argument | Host → IR | JS value → host `own` box: scalar bits, short string, short bigint (`enters`), or a host cell (dyn-ref, nibble 4-8) | export's `i64` params | Borrowed by the export unless its param is `own`; host keeps its owner | — | Host drops its owner after the call | `recover` frees unkept cells (counting host); NaNVM `recover` frees births in `mark+1..=at` | `count/module.mjs:282-300, 598`; `nanvm/module.mjs:215-242` [src] |
| B2 | Object admission | Host → IR | Host object cell → IR object (nibble 12) | export `any.ir_object`, `any.forget` | `ir_object(own o)` consumes the host cell; nested plain objects copied, arrays and other values kept as host cells | Owned IR object, held by the host | Host calls `any.forget` (`dropAdmitted`) | **None: not rooted, recount frees it** (finding 3) | `containers/module.f.js:437-455`; `count/module.mjs:138-165`; `link/module.f.js:219-226` [src][run] |
| B3 | Export result | IR → host | IR box → crossed by `cross.body.*`: long string → `Units.make_string`; IR array / object → kept NaNVM copy; IR function → `nanvm_function`; long IR bigint → `Words.make_bigint`; short bigint stays (never-cross) | `make_string`, `make_bigint`, container makers, `make_function` | — | Owned by the host | Host `drop` (not recorded by the budget proof) | Not produced | `link/module.f.js:635-648, 708-713, 936-951` [src][run] |
| B4 | Host call | IR → host | IR array of arguments → kept NaNVM copy (`nanvm_copy`); callee a host cell | `Functions.call(f, args)` | `f` and `args` borrowed | Owned box of the host (host value; an object result stays a host object) | Lifetime pass drops the result and the copy owner | Host keeps the JS throw (`held`) and traps | `functions/module.f.js:165-172`; `count/module.mjs:542-557` [src][run] |
| B5 | IR function as value to host | IR → host | IR function block (nibble 13) → NaNVM `make_function(cross.code.f, crossed frame, length, text)`, kept at `+8` by a park | `make_function`, container makers, `park` | Frame items crossed one by one | Owned host function value | IR block's last drop runs `release_copy` (`unroot` + `drop`) | `recover` revokes the park (slot admitted in `mark+1..=at`) | `functions/module.f.js:107-152`; `containers/module.f.js:323-330` [src][run] |
| B6 | Host callback into IR code | Host → IR | Host calls the JS function of B5 → table entry `cross.code.f(self, args)` with host boxes | table (`call_indirect` via JS) | `self` and `args` are host cells, borrowed; code reads them with `l0.frame`, `l0.item`, `l0.length` | `cross.code.f` crosses its result | Host wrapper drops `self` and `args` | Counting host: rethrows `held` to JS, no `recover`; NaNVM host: not this path | `count/module.mjs:509-540` [src][run] |
| B7 | IR throw | IR → host | Any value → crossed (owned) into a host value | `Functions.throw(own v)`, host `has_thrown`, `thrown` | Owned | Host materializes once with `thrown`, owns it | — | Host calls `recover` after `thrown` | `l0/module.f.js:93-98, 262`; `link/module.f.js` `cross.Functions.throw` [src][run] |
| B8 | Host throw | Host → IR → host | JS exception → host `held` (counting) / `n.throw(own(e))` (NaNVM) → trap | `call` traps; `fail` for native rows | — | — | — | IR frames abandoned; outer host `recover` | `count/module.mjs:549-555, 602-605`; `nanvm/module.mjs:165-176, 329-332` [src][run] |
| B9 | Bigint admission | Host → IR, per use | Host bigint cell → short box or long block (nibble 10) | `BigInt.length`, `Words.sign`, `Words.read_words`, `Words.scratch` | Borrowed source | Owned IR bigint per use | Dropped by lifetime pass | Recount | `bigint/module.f.js:366-400` [src][run] |
| B10 | Bigint fallback | IR → host | IR bigint → host bigint (`nanvm_bigint`) | `Words.make_bigint`, `Native.bigint*` | Copied, owned copy | Host result, admitted back by `bigint_short` | Lifetime pass | Native row records `bigintTooLarge` with `fail` and rethrows | `bigint/module.f.js:189-192, 346-362`; `native/host/module.mjs:62-80` [src][run] |
| B11 | Host strings | Host → IR | Host string cell (form 2) stays; IR string ops fall to L0 | `String.length`, `unit`, `concat`, `substring`, `from_unit`; `Units.make_string` for mixed concat | Borrowed | Owned host string for host-only ops | Lifetime pass | Recover | `string/heap.f.js:1-30, 136, 186-192` [src][run] |
| B12 | Literals and constants | IR → IR (init) | Short box or static UTF-16 block; constants rooted by `root_constant` | `init`; `heap.root` | — | Constant global | Never released | Root survives recount | `link/module.f.js:351-365`; `any/module.f.js:302-306` [src] |
| B13 | Host brackets | Host → IR | — | exports `heap.enter`, `leave`, `note_throw`, `recover`, `root`, `park`, `unroot` | — | — | `leave` recounts at depth 0 if pending | `recover` revokes `mark+1..=at`, recounts at depth 0 | `heap/module.f.js:360-443, 461-521`; `link/module.f.js:446-449` [src] |
| B14 | Loader services | Host → IR | Memory, table, `data_base`, `table_base`, `scratch`, trap text (Any's constants are the hosts' only where Any is not linked) | `fjs:l0` globals; NaNVM `reserve`, `trap_text_*` | — | — | — | — | `count/module.mjs:363-403`; `nanvm/module.mjs:333-379` [src] (L1b and L2 of [one-loader.md](../../../fjs/ir/l0/host/todo/one-loader.md)) |

**Nested calls and re-entry.** B4 → B6 → B4 nests: a host callback that
the IR called may call an IR function that calls the host again **[run]**
(`nestedHost` below answered 42 with no leak on the counting host). Each
level's arguments are separate arrays and separate NaNVM copies. No
level shares a scratch address except `Words.scratch`, which is one word
at a fixed address; `bigint_admit` writes it and reads it back with no
call between, so it is not re-entered today **[src]**.

## 3. Ownership and lifetime traces

### 3.1 `callMany`, one host call (B4)

Observed per call on the counting host **[run]**: one `begin_array`, two
`push`, one `seal`, one `call`, two `dup_ref`, three `drop_ref`. In order,
from the source **[src]**:

1. The lowering builds `[acc, i]` as an IR array (nibble 11) in the IR
   heap (`from_fast/module.f.js:96-103`).
2. Any's `call` sees a host callee (not nibble 13) and an IR array, and
   calls `nanvm_copy(args)` (`functions/module.f.js:170-171`).
3. `nanvm_copy` finds no kept copy, so `nanvm_made` builds one with
   `begin_array`, `push` per item (each item through `nanvm_item`),
   `seal`, then `keep_copy` parks it with `Heap.park` and stores the
   handle plus one at `+8` (`containers/module.f.js:323-347`).
4. `Functions.call(f, copy)` borrows both. The host reads the array,
   applies the function and answers a new box of the result
   (`count/module.mjs:542-557`).
5. The lifetime pass drops the copy's owner (`drop_ref`). When the IR
   array is dropped, `release_copy` unroots the park and drops the copy
   (`drop_ref`), then the array's block is freed.

The kept copy is what keeps `===` across the crossing for arrays; for an
arguments array that is never compared it is pure overhead.

### 3.2 Admitted host object (B2)

1. Host `own(o)` makes a host cell; `any.ir_object` consumes it and
   answers an owned IR object (`admitHostObjects`, `count/module.mjs:138-146`).
   Admission reads the host object with `length`, `key`, `item` and drops
   it with `drop_ref` **[run]**.
2. `h.keep()` then calls `heap.enter` (`bracket.mjs:72-75`). The export
   borrows the object.
3. Normal return: the host calls `any.forget` (`dropAdmitted`), which
   drops the IR object through Any's hooks.
4. Throw: `recover` at depth 0 runs the recount. The object has no root,
   so the recount treats it as garbage. **[run]**: release paged heap,
   object `{ x: 1, y: { z: 3 } }` → the recount traps in
   `heap.walk_pages`; debug paged heap → the recount frees it and a later
   `nested(o)` or `any.forget(o)` traps. Calling `any.forget` before
   `recover`, or `heap.root` on the outer object before the call, avoids
   both. A flat object `{ a: 1 }` and `{ y: { z: 3 } }` alone did not
   trap in the release heap, but are freed under the host all the same.
   An abandoned nested structure that the IR itself built was reclaimed
   with no trap (`abandon` below), so the trap is specific to the
   admitted, unrooted shape. Its root cause is not established here.

### 3.3 IR function returned and kept by the host (B5, B6)

1. `adder(5)` makes an IR function block. Its result crosses through
   `nanvm_function` → `nanvm_made_function`: a host array of the crossed
   frame (`begin_array`, `push`, `seal`), then `Functions.make_function`
   of the block's slot-2 entry (the `cross.code.*` wrapper), parked at
   `+8` **[src][run]**.
2. The IR block is dropped at the end of the export; its last drop gives
   up the park. The host keeps only its own function value, whose frame
   is a host array of host values.
3. Each later host call runs the table entry with host `self` and `args`
   cells; the code reads its capture with `l0.frame`, `l0.item` and
   `l0.length` **[run]**. A throw and `recover` in between did not affect
   it **[run]**.

So today the retained callback holds **no** IR reference: the copy is
what makes retention safe. Removing NaNVM removes that copy.

### 3.4 Thrown value (B7, B8)

**[src]** `cross.Functions.throw` takes `v` owned and crosses it (a long
string through `make_string`, an IR container through its kept copy). The
host keeps the value. The host asks `has_thrown`, then `thrown` (which
calls `note_throw` first in both hosts' wrappers), reads the value, drops
the box, then calls `recover`. On the counting host `recover` frees every
cell above its kept count and clears `held` and open builders
(`count/module.mjs:580-597`). The Heap's `recover` pops the mark,
revokes root slots admitted in `mark+1..=at`, and recounts at depth 0
(`heap/module.f.js:424-436`).

Owners of a pending thrown value today: the host's `held` (counting) or
NaNVM's `thrown` slot. After `thrown` the host owns one box. The IR heap
holds none: an IR value is crossed before the throw.

## 4. Host calls without NaNVM argument arrays

The constraint: the callee is a JavaScript function; the IR has an
arguments array of its own heap; the host must see JS values and give a
JS value back.

| | A. Host reads the IR array's memory | B. Borrowed IR array, read through exported runtime functions | C. Positional host import per arity |
| --- | --- | --- | --- |
| What crosses | The IR array box; the host decodes header (`+0` length) and slot boxes (`+16`), and every block kind they name | The IR array box; the host calls exports such as `length`, `item`, `kind`, and string / bigint readers | `(f, a0, …, an-1)` boxes; no array |
| Representation coupling | High: JS must know containers.md choice 7, long strings, long bigints, objects' key slots, static strings and both short forms. A second copy of the layout that drifts | Box encoding only; the runtime answers its own layouts | Box encoding only; one import or one host adapter per arity |
| Ownership and borrowing | Borrowed for the call; host must not keep an address | Borrowed for the call; host that keeps an item past the call must take a root (a `dup` alone is invisible to the recount) | Each argument borrowed |
| Argument lifetime | Until the import returns | Until the import returns | Until the import returns |
| Memory growth | Any callback may grow memory and detach `memory.buffer`; every read must take a fresh view after any call into the module | Reads are calls; nothing to detach on the host side | Same as B |
| Nested callbacks | Recount never runs at depth > 0, so blocks stay; views must still be refreshed | Re-entrant by construction | Re-entrant |
| Conversion failures | A forged or unknown box must be a misuse trap, decided in JS | The runtime's readers trap as they do for the IR | Same as B |
| Result ownership | Host must make an IR value: needs admission makers (below) | Same | Same |
| Implementation complexity | Highest: a JS decoder for every kind, kept equal to the IR's | Low: exports of functions that exist (`any.length`, `any.item`, `any.kind`, String's readers) plus one JS converter, which export results need anyway | Medium: lowering, linker and loader change for each arity; a spread or rest still needs the array |
| Alternative runtime representations | Breaks with each layout change | Survives: the module that defines the layout answers | Survives |
| Speed | One host decode per item, no crossing | One WASM call per read | No array at all |

**Recommendation [prop]: B**, as the smallest viable contract:

- `call(f, args)` keeps its signature. Where `f` is a host function, the
  runtime passes its own IR `args` array, borrowed, and no NaNVM copy is
  made. The host converts each argument through exported functions of
  the linked runtime and passes JS values to the function.
- The result is converted by the same admission the export arguments use
  (B1/B2), and is owned by the IR.
- Nothing the host received may be used after the call returns unless
  the host took a root-table entry for it. A `dup` alone is not enough:
  the recount rebuilds counts from roots and container edges only, so an
  owner that only the host holds is freed by the next outermost
  `recover` (the same hole as finding 3; [§6](#6-recovery-invariants)).
- C stays a later speed lever, as the positional entry of
  [functions.md, choice 2](./functions.md#2-the-abi-of-a-functions-code)
  is for IR callees; A only if B's per-item calls are measured too slow,
  and then generated from the same layout definitions as the L1a codec.

What B needs that does not exist yet **[open]**:

1. A host value representation for a host function that is not a NaNVM
   cell (a handle in a host table, boxed as a new kind, or a function
   block whose code is a host trampoline). The NaNVM host already uses
   code indices from `HOST = 0x4000_0000` through its adapter
   (`nanvm/module.mjs:96-136`). If a host function's index is stored in a
   block word and read back with `code_at`, the per-index trust question
   open on #4347 (review thread 4815939198) applies to it.
2. Admission makers the host can call for a result: a long string, a
   long bigint, an array, a host function. Today `own` makes host cells
   and `reserve` (NaNVM) or the counting host's own memory holds the
   bytes.
3. The readers B exports for strings and bigints (units and words), so
   the host need not decode blocks.

## 5. Callback and exception contracts

### Callbacks

| Case | Today | After NaNVM | Status |
| --- | --- | --- | --- |
| Host function called by IR during the export (B4) | Host cell; NaNVM `call` | Host handle; host call per §4 | [prop] |
| IR function passed to a host callback and called during it (B6 inside B4) | NaNVM copy; `cross.code.f` reads host cells | IR block borrowed by the host for the call; calls through an exported entry | [prop] |
| IR function retained by the host after the export (B5) | NaNVM copy, no IR reference | Needs a root-table entry owned by the host and a release call; optionally a `FinalizationRegistry` that calls it | Decided: D4 (a) |
| Host function retained by IR (in a constant, or in an IR container that outlives the call) | Host cell counted by `Ref`; constants rooted by `root_constant` only for IR blocks | A host handle that the IR counts; the host table entry lives while the IR holds it | [open] |
| Re-entry from a retained callback after a recover | Works [run] | Works only if the entry is a durable root that `recover` does not revoke (admitted before the mark) | [prop] |
| A callback called after its instance is gone | Not handled | Should trap | [open] |

What keeps captured values alive: today the crossed frame in NaNVM
(host cells). In the IR, the function block's slots (from slot 3) own the
captures; the block is freed at its last drop, through `release_slots`
**[src]**. A host-retained IR function must therefore hold one owner of
the block through a root.

### Exceptions: three different things

| Kind | How it shows | Who owns the value | Recovery |
| --- | --- | --- | --- |
| Language throw | `Functions.throw(own v)` traps; host `has_thrown` = 1 | Host after `thrown` | `note_throw`, then `recover` |
| Misuse | IR `misuse` / import precondition traps; `has_thrown` = 0; NaNVM keeps `trap_text` | No value | `recover` with no `note_throw` (admits-now) |
| Engine trap | Stack overflow, out of bounds, a JS host error that is not a FunctionalScript throw | No value | As misuse; the instance's state may be inconsistent (not analyzed) |

Traced paths **[run]** unless marked:

| Path | Result on the counting host |
| --- | --- |
| IR throws a host string | `threw "abcdefgh"`, nothing left |
| IR throws an admitted IR object | Value crossed as a host object; then `recover` frees the admitted IR object under the host (finding 3) |
| Host callee throws inside `callMany` | `threw "boom"`; `recover` freed the abandoned host cells |
| IR closure throws inside a host callback, host catches | Callback answers `'caught:TypeError…'`; export returns normally; no `recover`, `note_throw` left set until the next `recover` |
| Same, host rethrows | Outer export throws the TypeError; outer `recover` frees what both levels left |
| Throw, `recover`, then a successful call on the same instance | Succeeds, with only the expected cells live |
| Failure during admission or conversion | Not run. `ir_object` reads with `item`/`key`, which trap as misuse on a forged cell **[src]** |
| A throw of an object literal the records pass made a product | Refused at link: `cross.Functions.throw's v is any, not { … }` (loud, at compile time) |

## 6. Recovery invariants

Existing policy, to preserve **[src][hist]**
([h4.md, choices 3 and 5](./h4.md#5-when-recount-runs)):

1. `enter` pushes the admit counter as a mark and adds one to the depth;
   `leave` pops it and, at depth 0, recounts only if a recover marked one
   pending.
2. `note_throw` snapshots the admit counter as `at`; `recover` pops the
   mark, revokes root slots admitted in `mark+1..=at`, and recounts only
   at depth 0. A nested `recover` marks pending instead. So a recover
   never frees what a live outer frame holds.
3. Constants are rooted once by `root_constant` at `init` and never
   unrooted.
4. The recount follows only IR boxes in `root` slots; `park` slots hold
   opaque bits.

What 7b and L3 must add or settle **[prop]**:

- **Host-held IR values are roots.** Every IR value the host holds past
  a call into the module (admitted arguments, retained results, retained
  callbacks) is a root-table entry, admitted **before** the `enter` of
  any call it survives, so `recover` keeps it. This is heap.md's "The
  host" entries.
- **One bracket rule for every host.** The loader brackets each export
  call and each host→IR callback with `enter` / `leave`, and calls
  `recover` exactly when it catches a trap from that call. Today the
  counting host never calls `leave`, and does not bracket callbacks.
- **A pending thrown value is a root** while it waits: functions.md,
  choice 5, option A (Heap root slot and pending flag, `has_thrown` /
  `take_thrown`) **[hist]**. Since no IR code catches, the value moves
  from the `throw` to the outermost host that takes it; nested host
  wrappers rethrow it as a JS value after taking it.
- **A host-originated throw needs no admission.** The host can keep its
  JS value (as the counting host's `held` does) and only trap the IR.
- **NaNVM's parking ends, rooting does not.** `keep_copy` / `kept_copy` /
  `release_copy` exist only for NaNVM copies. The root table, `root`,
  `unroot`, `root_constant`, `note_throw` and the mark stack stay for
  constants, host entries, retained callbacks and the pending throw.
- Exception-based recovery stays the separate experiment of
  [recover-by-exceptions.md](../../../fjs/ir/todo/recover-by-exceptions.md).

## 7. Static imports versus observed execution

Benchmark module at the pin, default options **[run]**:

| Phase | Observed calls (counting host) |
| --- | --- |
| Declared imports | 54: `fjs:l0` 36 (memory, table, `data_base`, `table_base`, 32 functions; Any's constants are the IR's own, not imported), `fjs:l1-native` 18 |
| Initialization (`init`) | none |
| Admission (`readFields`'s object) | `length`, `key` ×2, `item` ×2, `drop_ref` (NaNVM-shaped reads, served by JS) |
| Export execution | `callMany` only: `begin_array`, `call`, `push`, `seal`, `dup_ref`, `drop_ref` |
| Result conversion | none for these results (numbers, short bigint) |
| Result release | host's own `drop`, not observed |
| Recovery | not exercised by the benchmark |

Outside the benchmark **[run]**: a module function used as a value adds
`begin_array`, `seal`, `length`, `dup_ref`, `drop_ref` to `init`; long
string, IR array, IR object and IR function results add
`make_string` / `begin_array` / `push` / `push_property` / `seal` /
`make_function` to the export phase; long bigints add `BigInt.length`,
`Words.sign`, `read_words`, `scratch` and `make_bigint`; host strings
add `String.length` / `concat`.

JavaScript host services versus Rust: on the counting host every
`fjs:l0` name is a JavaScript function, so an observed name is legacy
NaNVM-shaped ABI use, not Rust execution. On the NaNVM host the same
names are Rust. The budget proof runs only the counting host.

## 8. Retirement prerequisites

| Mechanism | Class | Consumers at the pin | Evidence required before removal |
| --- | --- | --- | --- |
| `nanvm_copy`, `nanvm_made`, `nanvm_object`, `nanvm_made_object`, `nanvm_item`, `nanvm_key` | Temporary NaNVM adapter | `linkCrossing` wrappers; Any's `call`, `find`, `join` with NaNVM operands | No NaNVM container consumer: host calls per §4, export results converted by the host, no host array or object cells reaching IR code |
| `nanvm_function`, `nanvm_made_function`, `make_crossable`, `cross.code.*` | Temporary adapter | IR functions crossing to the host | Host-retained IR functions as root entries (D4) and an exported entry the host calls |
| `nanvm_bigint`, `nanvm_arg`, `nanvm_any`, `Words.make_bigint` | Temporary adapter | Bigint fallback, long bigint results | Oversize decision (D5); host reads long bigints through exports |
| `Units.make_string` | Temporary adapter for NaNVM consumers | Long-string crossings, mixed `concat` | Host reads IR strings through exports; no form-2 operand |
| `linkCrossing` | Temporary adapter (its export-result role moves to the host converter) | Every program | All wrapper kinds unused; a proof that the default module imports none of the makers |
| `keep_copy`, `kept_copy`, `release_copy`, `kept_bits`, the `+8` word | Temporary (NaNVM-specific parking) | Arrays, objects, functions that cross | No crossing makes a copy; `same` no longer consults a kept copy |
| `Heap.park` | Unresolved | Kept NaNVM copies; planned `String.root` of short / NaNVM forms | Whether host handles of non-IR values (host functions) use it |
| Root table, `root`, `unroot`, `parked`, `root_constant`, `enter`, `leave`, `note_throw`, `recover` | Durable ownership mechanism | Constants, recovery; host entries (to build) | Not removed; L3 changes who calls them |
| Form-2 (host) strings in String's heap path | Temporary | Host string arguments and host results | Host strings admitted (D9) |
| `Ref` rows (`dup_ref`, `drop_ref`, `same_ref`, `kind_ref`) | Temporary | Every host cell | No host cell inside the IR: host functions as handles (D9) |
| Native fallback rows (`fjs:l1-native`) | Temporary, partly | Oversize bigints [run]; general number rows (see [number-rows-in-ir.md](../../../fjs/ir/todo/number-rows-in-ir.md)) | Per-row: a run with the Native import absent |
| `Words.sign`, `read_words`, `scratch`; `BigInt.length` residual | Temporary | Per-use bigint admission | Admission at entry (D9) |
| `any.ir_object`, `any.forget` | Required host capability (shape may change) | Loader admission | Replaced by general admission exports |
| `withHeap`, `containers: false`, `functions: false` | Optional differential / temporary | Proofs (`functionBudgets`), roadmap forks | Proofs migrated; keep until 7c–7d say so |
| `paged: false`, `debug`, `checkedKind` | Optional testing (durable) | Proofs, debug builds | Not retired by step 7 |
| NaNVM adapter `invoke` and `HOST` index range | Temporary (NaNVM host only) | NaNVM host | NaNVM host retired or kept as differential (D8) |
| Memory, table, `data_base`, `table_base`, trap text | Required host capability | Every module | Provided by the JS loader (L2) |
| Benchmark budget proof, `nanvm.test.mjs` | Optional differential testing | CI | D8 |

## 9. Proof coverage and missing witnesses

Existing **[src]**: `benchmark/proof.mjs` (observed names per program,
admission excluded, no recovery); `wasm/testlib.mjs` `run` (twins, fresh
counting host per case, no Heap bracket bound); `nanvm/nanvm.test.mjs`
(programs again on NaNVM, Heap bracket bound with `withIrHeap`, host
bigint admission); `heap/paged.proof.mjs` (seeded recount runs with
caught throws); `link/proof.f.js` (wrapper shapes);
`containers/proof.mjs` (crossing, kept copies).

Missing witnesses, each a proof that 7b–7e should add:

1. Host-held admitted values across `recover` (fails today, finding 3).
2. `f(o, o)` identity for objects, against the chosen rule (D3).
3. A retained IR function called after the export, after a recover, and
   after its release (trap).
4. A throw from IR code inside a host callback, caught by the host, then
   another throw and recover on the same instance.
5. Static imports of a default module compared with the documented
   loader contract (not only observed names).
6. Init budget of a program with a module function used as a value.
7. Oversize host bigint at admission and in each row.
8. Phase-split budgets: init, admission, export, result conversion,
   release, recovery.
9. A run with no Rust module available.
10. Memory growth during a host callback while the host reads arguments.

## 10. Programming prerequisites by step

- **7b1 (host call).** D1, D2. Export the readers B needs. Make `call`
  pass the IR array for a host callee. Add a host converter shared with
  export results. Budget: `callMany` loses `begin_array`, `push`, `seal`;
  `call` stays until the host import is renamed. Witness 10
  (`functions.proof.mjs`, `callGrow`). Witness 8 moves to L3: the phases
  past init and export (admission, result conversion, release, recovery)
  are the loader's, which L3 makes one.
- **7b2 (functions and callbacks).** D4, D9 (host functions). Host
  function handles; retained IR functions as root entries with a release;
  the empty frame of shared function constants built in the IR heap
  (finding 7). Witnesses 3, 6.
  Built (first part): the shared constant of a module function used as a
  value builds its empty frame through the IR heap's `Arrays` where
  function values are the IR heap's, so `init` calls no host import
  (witness 6, `functions.proof.mjs` `initBudget`); a function that the
  host keeps past the export is still callable after a caught throw's
  recover (witness 3, its first half). Left for 7c, where results stop
  crossing as NaNVM copies: today a retained IR function is the host's
  copy, which holds its own frame, so there is no IR box for a root entry
  to hold or a release to give back, and host functions are NaNVM or
  counting-host cells until `Ref` goes. Root entries with an explicit
  release (D4) and host functions as handles (D9) land with that change.
- **7b3 (thrown values).** D6. Heap root slot for the pending throw,
  `has_thrown` / `take_thrown`; host wrappers that take and rethrow.
  Witness 4. Built: the Heap keeps the owner of the pending throw in its
  meta page (`throw_value`, a `park`-marked store), Any takes over
  `Functions.throw` where it holds function values, a host reads the
  throw through `heap.has_thrown`, `heap.take_thrown` and
  `any.host_value`, and `recover` gives up a throw that no host took.
- **L3 (heap-only brackets).** D10. `enter`/`leave` in the IR's export
  entries, `recover` once per caught trap in the loader; host
  entries for admitted values (finding 3, the defect, may land earlier as
  its own fix). Witnesses 1, 8.
  Built: `linkBrackets`, after `linkCrossing`, makes each export but the
  host-only ones of Any and the Heap an entry that calls `heap.enter`, its
  body (moved to `bracket.body.*`, which every call inside the program
  names), then `heap.leave`. Each code that the program hands the host as
  a function's entry (`make_crossable`'s entry, `make_function`'s code,
  L0's `Functions.make_function`'s code) gets a bracketed
  `bracket.code.*`, and `make_function` becomes `make_crossable` of the
  code and that entry, so the program's own calls enter nothing. A
  program can still re-enter itself with no host between, through NaNVM's
  `call` of a function that the host gave back, so a trap can abandon
  several marks: the Heap exports `depth` and `recover_to(d)`, which gives
  up the marks above `d + 1` and recovers the one at `d + 1`, so its
  revocation covers theirs. A host reads `depth` before it calls an entry
  from a function's wrapper and calls `recover_to` of it when it catches;
  at the top it calls `recover_to(0)`; `keep` enters nothing. The admitted
  values' entries are host-held-roots.md's A (#4497), which this stacks
  on. Results are not rooted before `leave`: every result that can hold a
  reference crosses to the host's form in `linkCrossing` first. Not done
  here: witness 8 (phase budgets), which waits for the shared loader; and
  NaNVM's own births still have no per-call bracket, so a host that keeps
  a NaNVM copy that a returned call left must `keep` after that call, as
  `arrays.proof.mjs` now does.
- **7c–7d (retire compatibility paths).** §8's evidence per row; D3 and
  D9 for admission; D5 before the bigint fallback goes. Witnesses 2, 7.
  Built (7c1, results through readers): where Any holds arrays,
  `linkCrossing` no longer wraps an export's result, which stays the IR's
  (D2: IR-owned). Any exports host-only readers: `host_kind` (0 for a
  value that the host reads itself, 1 for a string of the IR's units,
  2 an array, 3 an object, 4 any other), `host_units` and
  `host_units_length` (the host reads a string's units from the memory),
  `host_raw_item` and `host_raw_key` (a new owner of an item or a key as
  it is, which the host reads and forgets), and `host_crossed` (a value of
  kind 4, a function or a bigint, crossed as before until 7c2 and 7c3).
  Both hosts' `read` and `drop` take the IR's values too once bound, and a
  host function's arguments are read the same way. The paged heap's
  pending recount moves from the outermost `leave` to the next outermost
  `enter`, so the host reads a result after its export returns: a result
  is the host's to read and give back before its next call, and anything
  it keeps past that it holds by a root entry.
  Built (7c2a, admission by the host): where the program exports Any's
  builders, the host admits its values into the IR heap itself, with no
  NaNVM copy: a string that is not short is a new IR string
  (`host_string`), whose units the host writes at `host_units`; an array
  and a plain object are built with `array_*` and `object_*`, each item
  admitted the same way; a function or a long bigint stays the host's own
  until 7c2b and 7c3. One pass keeps a memo of the arrays and objects that
  it admitted (D3), so `f(o, o)` sees `o === o` and `[o, o]` holds one IR
  object twice (`host_dup`), and a value that holds itself is refused.
  Every admitted IR value, a string too, is rooted until `dropAdmitted`.
  Built (7c2b, IR functions borrowed until kept, D4 and D9; Sasha picked
  "borrowed until kept" on 2026-12-11): on the counting host, a function
  of the IR heap that the host reads is a JavaScript function that borrows
  it until the host gives back what it came in, the result that held it
  (`drop`) or the arguments of a host callee (the callee's return).
  Calling it admits the arguments as one rooted IR array, roots a
  borrowed function for the call, and calls `any.host_call`, an entry
  that brackets the Heap; past its borrow a call is refused.
  `keepFunction(f)` takes a root entry while `f` is borrowed and answers a
  function that stays callable, through a caught throw's recover too,
  until its `release()`, once; after that a call is refused. A function of
  the IR's that the host hands back, admitted or returned from a host
  callee, is the same IR function, not a host function around it; so is
  one in an array or object that a host callee answers, which is copied
  into the IR heap for it (D9), while a container that holds none stays
  the host's own value. A result of the IR's that the host reads moves
  the host's count into a root entry until its `drop` (D2), so the
  recount that follows a caught throw keeps what the host may still call.
  Host
  functions stay host references (D9's handles) until `Ref` goes in 7d. A
  function in the result of a call of an IR function is the host's copy
  as before, and the NaNVM host keeps crossing functions as copies, as the
  differential host until 7e.
  Built (7c3, one bigint limit, D5): a host's or NaNVM's bigint past
  NaNVM's limit of `2^14` words is refused where the IR admits it, with
  NaNVM's `RangeError: Maximum BigInt size exceeded`, and no bigint row
  falls back to Native for size. A row whose bound of its result is one
  limb past the limit computes it and checks the result, as NaNVM's
  `within_limit` checks the result and not a bound; past that, every
  result is past the limit and the row throws. A shift left by a long
  amount answers 0 of 0 and throws otherwise. What still calls Native is
  not size: `bigintLess` of a bigint and a value of another kind, and
  the conversions of a NaNVM string.
  Built (7d1, imports reached): a module imports only the functions of
  an interface that it reaches, a call or the kind of a sealed type that
  a `match` reads, so a host need not give the rest. The benchmark
  programs went from 54 imports to 33, which `benchmark/proof.mjs`
  `imports` pins: `Units.make_string`; `Ref`'s `dup_ref` and `drop_ref`;
  `Words` (`make_bigint`, `sign`, `read_words`, `scratch`); String's
  NaNVM rows (`length`, `unit`, `from_unit`, `concat`, `substring`);
  Containers' (`length`, `item`, `find`, the builders, `join`, `key`);
  Functions' (`length`, `make_function`, `call`, `text`, `throw`);
  Native's `bigintLess`; and the loader's memory, table and bases. Each
  is a row that 7d retires, or `call`, which stays for host callees.
  Where each is reached: L1's `toIterable`, `toPrimitive` and `toString`
  build NaNVM arrays (`begin_array`, `push`, `seal`, `make_string`),
  since L1 is lowered without IR containers; the bigint rows throw
  through `Functions.throw`; `bigintLess` of a bigint and another kind
  calls Native; and every other row is a fallback of Any's for a value
  of NaNVM's (its strings, arrays, objects, functions, bigints) or the
  crossing to NaNVM (`nanvm_made*`, `nanvm_item`, `nanvm_bigint`), which
  only the NaNVM differential host and `containers: false` or
  `functions: false` still give a program. Plan: 7d2 the bigint throws,
  7d3 L1 with IR containers, 7d4 `bigintLess` of mixed kinds; the NaNVM
  fallbacks and crossing go with the differential host in 7e (D8), and
  `Ref`'s `dup_ref` and `drop_ref` and `Functions.call` stay as the
  host's own handles and calls (D9).
  Built (7d2, bigint throws in the Heap): where Any holds function
  values, a bigint row's error (a zero divisor, a result past the limit)
  is Any's own `throw` of the IR string, through a `bigint_throw` row,
  so the program no longer imports `Functions.throw`; with
  `functions: false` it is NaNVM's throw of the crossed string, as
  before.
  Built (7d3, L1 with IR arrays): a module that links no L1, L1 itself,
  builds its arrays in the IR heap where it is lowered with
  `containers: true`, and every site that lowers L1 for a program passes
  it, so L1's `toIterable`, `toPrimitive` and `toString` call no NaNVM
  builder (`benchmark/proof.mjs` `l1Builders`). `link` takes an L1 that
  imports `Arrays` where the program does, and refuses it where the
  program does not; an L1 that builds NaNVM's arrays still links, until
  7e. The import list does not shrink yet: the crossing to NaNVM
  (`nanvm_made*`) still calls the same builders.
  Built (7d4, `bigintLess` of mixed kinds): a bigint against a number
  orders exactly, by sign and then the magnitude against the number's
  mantissa and exponent, and against a string reads it as JavaScript's
  `StringToBigInt` (ECMA-262 white space trimmed, `0x`, `0o` and `0b`
  in either case, a sign only before decimal digits, a bigint past the
  limit refused as everywhere), all in the IR. The programs no longer
  import any row of `fjs:l1-native` (32 imports to 31).
- **7e (representation and exit).** D7, D8. Witnesses 5, 9.
  Built (7e1–7e3, a JavaScript loader first, the owner's pick of
  2026-12-12): the `fjs.layout` codec in FunctionalScript, one loader
  (`l0/host/load.mjs`) for every ordinary instantiation, the program's
  inputs admitted into its IR heap at entry (`loadAdmitting`, D9), and
  the demo page's IR route on the counting host with no NaNVM L0. With
  inputs admitted the counting host runs the benchmark about as fast as
  NaNVM's `.wasm` did, but for host calls (`callMany`, 3×).
  Built (7e4, D8): the NaNVM host, its differential test
  (`nanvm.test.mjs`) and CI's `nanvm-l0-wasm` build are removed; the
  demos' sort and Collatz run is a host proof. The Rust crate
  `nanvm/l0-wasm` itself stays until the owner retires it.
  Built (7e5a, the owner's pick of 2026-12-12, "copy every answer into
  the IR"): whatever a host callee answers is admitted into the IR heap
  at its entry, as a program's inputs are; a container or function of
  the IR's that it was given, and a host value that it was given, come
  back as themselves, and only a host function stays the host's. With
  every value that enters admitted, the rows that read a value of the
  host's (String's, Containers' and `Words`' fallbacks, `Units`) and the
  crossings can go next.
  Built (7e5b): a long bigint is admitted as a new one of the IR heap,
  whose 32-bit limbs the host writes between Any's `big_alloc` and
  `big_finish`, and a long result's limbs are read in place
  (`host_big_count`, `host_big_sign`, `host_big_limbs`; `host_kind` 5),
  so no `Words` or `BigInt` import is called for them; one past NaNVM's
  limit is refused at admission with `bigintTooLarge` (D5), the limit
  read from the bigint module (`limbsMost`, D7). The test harness admits
  a program's inputs as the loader does, so an admitted array or object
  that a result answers is equal to the input, and only a function of the
  host's must be the very value.
  Built (7e5c1, the owner's pick of 2026-12-12, "tie it to the function
  that answered"): a function of the IR's in what a call of a function
  of the IR's answers is the IR's own, not a host copy. It is borrowed
  as long as the function that answered it: in that function's scope,
  or, for a kept one, until its `release`. The result stays held by a
  root entry that no call owns (`heap.hold`) until then, so a caught
  throw's recover keeps it too.
  Built (7e5c2): with every bigint admitted, the bigint rows read only
  bigints of the IR's; `bigint_admit` and the `BigInt.length` fallback
  are gone, and a bigint of the host's is misuse.
  Built (7e5c3): the String rows read only strings of the IR's, and a
  string of the host's is misuse. The counting host admits each string
  it owns once the program is bound, and the text of a host function.
  `String.from_unit` is the IR's (a short box), so the programs import no
  row of L0's String.

## 11. Decisions for the owner

All ten were decided by Sasha on 2026-12-10, in this order: D1 option B
(speed to be improved later where possible); D2 borrowed args, IR-owned
result, retention only through a root entry; D3 (b), one memo per
admission pass; D4 (a), root entry plus explicit release,
`FinalizationRegistry` only as a deferred backstop; D5 (a), refuse
oversized bigints at admission; D6 (a) for IR throws (Heap root plus
pending flag), host throws stay JS values; D7 IR modules authoritative,
any host fast path reads constants the IR modules export; D8 keep the
NaNVM differential host through 7b–7d, delete it with the adapter in 7e;
D9 deep copy at entry with the D3 memo, host functions as handles; D10
`enter`/`leave` inside the IR's export entries, `recover` in the loader.
The table keeps the alternatives that were weighed.

| # | Decision | Alternatives | Recommendation | Steps that wait on it |
| --- | --- | --- | --- | --- |
| D1 | Host argument view | A memory reader; B borrowed IR array read through exports; C positional | **Decided: B** (§4); speed later if possible | 7b1 |
| D2 | Borrowing and result ownership | Args borrowed for the call vs copied; result owned by IR vs borrowed from host | **Decided:** borrowed args, IR-owned result; retention past the call only through a root entry, never a bare `dup` | 7b1, 7b2 |
| D3 | Host value identity and aliasing | (a) none, documented; (b) one memo per admission pass (one export call's arguments); (c) a persistent host↔IR identity table | **Decided: (b)**: `f(o, o)` agrees with JS; no promise across separate calls | 7c, admission |
| D4 | Retained callback lifetime | (a) root entry plus explicit release, optional `FinalizationRegistry`; (b) copy the frame out to JS; (c) refuse calls after the export | **Decided: (a)**, as heap.md's host entries; explicit `release` is the contract, `FinalizationRegistry` only a deferred backstop | 7b2 |
| D5 | Oversized bigints (past `2^14` words) | (a) refuse at admission with `bigintTooLarge`; (b) admit any size, limit results only; (c) keep a JS `BigInt` host service as fallback | **Decided: (a)**: one limit, no Native provider; whether NaNVM's `make_bigint` itself accepts such a value is not verified | 7c–7d, bigint rows |
| D6 | Thrown-value ownership and handoff | functions.md choice 5 option A (Heap root + flag); keep host-held values for host throws | **Decided:** A for IR throws; host throws stay JS values; a callback that catches reads, releases, then recovers its own bracket | 7b3 |
| D7 | Authoritative representation | IR runtime modules authoritative, Rust copy test-only; a shared generated table | **Decided:** IR authoritative; any host-side fast path reads constants exported by the IR modules, never hand-copied | 7e |
| D8 | NaNVM as optional differential host | Keep `nanvm.test.mjs` behind the adapter; end it with step 7 | **Decided:** keep through 7b–7d as a before/after check; delete with the adapter and crossing helpers in 7e; afterwards compare against the FJS interpreter | 7e |
| D9 | Admission scope at entry | Objects only (today); deep copy of arrays, strings and bigints too, host functions as handles; lazy admission on use | **Decided:** deep copy at entry with the D3 memo, host functions as handles. Proposed, not decided: a host may admit a value once, hold it by a root entry (D4) and pass it again borrowed (D2), with no copy | 7b2, 7c–7d |
| D10 | Who brackets | Each host as today; the shared loader for every export call and host→IR callback | **Decided:** `enter`/`leave` inside each IR export entry (including the entry host callbacks call), generated by the emitter or linker; the loader only calls `recover` once per caught trap, after reading the throw (D6). Fallback if the emitter stays untouched in step 7: the loader brackets | L3, L1b |

## Runs

Scratch scripts, not part of the repository, are kept in the project's
shared files (`host-boundary/probe/`). Each compiles a module with the
default program options through `lower`, `lifetime`, `check`, `emit` and
runs it on `counting(…, emitB, …)` wrapped by `withIrHeap`, with the
Heap bracket bound to the instance's `heap.*` exports, recording each
import per phase. Probe programs: `callMany`, `adder`, `passFn`,
`callWith`, `nested`, `first`, `add`, `twice`, `len`, `wrap`, `obj`,
`thrower`, `less`, `passThrow`, `same`, `pair`, `nestedHost`, `abandon`.
The benchmark's own `proof.budget` and `proof.functions` were run
directly. Under a 20000-word bigint, the counting host's `read_words`
recomputes the magnitude's word count on each one-word call, so
admission is quadratic there; such runs were dropped.

Not run: NaNVM's `.wasm`; `npm start` checks (this PR changes Markdown
only).
