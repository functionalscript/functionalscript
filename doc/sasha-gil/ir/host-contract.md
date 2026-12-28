# The JavaScript host's contract (S3)

**Status:** decided, 2026-12-14 (Sasha picked C1-C7), for independent review. Source baseline:
`claude/project-thread-o0hh9r-s2nibbles` at `0cd4012b13` (S2 done, #4567).
Stream S3 of [after-step-7.md](./after-step-7.md#s3-a-host-contract-of-its-own-after-s2-step-1).
Decisions [C1-C7](#7-decisions) were picked by Sasha on 2026-12-14; [§9](#9-follow-up-prs) lists the PRs that carry them out.

This note states what a host and a linked program promise each other, now
that no Rust is left between them. It names the parties, the values that
cross, the 10 imports a program takes, the exports a host may call, and eight
rules (identity, ownership transfer, borrowing, duplication, release,
callback lifetime, recovery). A smaller import list is not the contract; the
rules are. The names are those of [§8](#8-the-rename).

## 1. Parties and scope

- **A program** is what `lower` makes of a module and the linker composes
  with L1 and the runtime (Any with functions, String, Heap, Bigint,
  Number), checked and emitted: the benchmark programs, the demos, and
  every `.f.js` that `testlib` runs as a linked program. The contract is
  for programs only ([C1](#7-decisions)).
- **The host** instantiates a program, provides its imports, calls its
  exports and owns the values of its own world (JavaScript values). Today
  it is the JavaScript host ([js/module.mjs](../../../fjs/ir/host/js/module.mjs))
  through the one loader ([load.mjs](../../../fjs/ir/l0/host/load.mjs)).
- **Out of scope:** a module that is not a program (a runtime module alone,
  a proof that lowers with no Any) still reaches the old L0 view rows
  (`Units.make_string`, `Words.*`, the Containers builders, `kind`, ...)
  and the host's cells of kinds 4-7. These rows are a test surface, not the
  contract ([§6](#6-what-the-host-still-has-that-the-contract-leaves-out)).

## 2. Values at the boundary

Every `i64` that crosses is a NaN box whose layout the IR modules own (D7:
hosts read Any's exported constants). Three classes:

| Class | Box | Counted | Who reads it |
|---|---|---|---|
| Scalar | number, `undefined`, `null`, boolean, short string, short bigint | no: the bits are the value | anyone, from the bits |
| IR reference | a block of the IR heap (string, long bigint, array, object, function) or a static string of the data segment | by the IR heap | the host, only through the program's readers (§4) |
| Host reference | kind nibble 8, a host cell index | by the host | the program, only through the imports (§3) |

A host reference in a program is **only a host function** (S2 step 4: Any's
`hostKinds = [[8, 8]]`; any other host kind is misuse in the checked Any and
not read by the plain one). Every other host value is copied into the IR at
entry (D9) or is a scalar.

## 3. Imports: what a host provides

A program imports these, module `fjs:host`; the benchmark programs and
Collatz import exactly the first nine, pinned by `benchmark/proof.mjs`
`imports` and the Collatz proof. `fn_same` is the tenth contract import
([C7](#7-decisions)), and `pow`, for a program that raises a number to a
power, the eleventh (Sasha, 2026-12-22). `frame` of a host function is
misuse, so a program imports at most the eleven below:

| Import | Type | Contract |
|---|---|---|
| `memory` | memory | The program's linear memory. The host writes into it only inside an admission call (§4) and only where the program's export told it to (`host_units`, `big_alloc` limbs). |
| `table` | table of funcref | The loader's table. The host fills nothing in it; the program's own codes are its elements from `table_base`. |
| `data_base` | global i32 | Where the data segment starts; the module's `fjs.layout` section gives its size and the host's `scratch` past it. |
| `table_base` | global i32 | Where the program's codes start in `table`. |
| `fn_dup(b)` | i64 → i64 | `b` is a live host reference. One more owner of it; answers `b`. |
| `fn_drop(b)` | i64 → () | `b` is a live host reference, owned by the caller. One owner fewer; the cell is freed at zero. |
| `fn_length(f)` | i64 → index | `f` is a borrowed host function: its `length`. |
| `fn_text(f)` | i64 → i64 | `f` is a borrowed host function: its text, as a new IR string the caller owns. |
| `fn_call(f, args)` | i64, i64 → i64 | `f` (host function) and `args` (an IR array) are borrowed. The host calls `f` with the items read in place, and answers a value the caller owns (§5 R2). A throw of `f` is a JavaScript exception that passes the program's frames (R7). |
| `fn_same(a, b)` | i64, i64 → i32 | `a` and `b` are borrowed host references: 1 where the cells hold the same JavaScript value, else 0 (R1, C7). |
| `pow(a, b)` | f64, f64 → f64 | `a ** b` as ECMAScript's `Number::exponentiate` has it, by the platform's `pow`: `Math.pow` in JavaScript. C's `pow` differs in two cases, where the host answers `NaN`: `b` is `NaN` and `a` is 1, and `a` is 1 or -1 and `b` is infinite. |

A debug or checked program also imports `kind_ref`, which asks the kind of a host reference. That row stays outside this contract: a plain program does not import it, and the table does not list it. The program loader and the contract host `jsHost` offer it, and no other row outside the table: a module that imports one fails to instantiate.

An import given bits of the wrong class (an IR reference to `fn_dup`, a
freed cell, a non-function to `fn_call`) throws a text that starts with
`fjs:l0 host:`; the program has no way to catch it (no `catch` in FJS).

## 4. Exports: what a host may call

| Group | Exports | Use |
|---|---|---|
| Start | `init` | Once, after instantiation and `bind`: builds literals and constants. |
| Entries | each exported function of the module | Arguments are boxes the host owns and lends; the result is a box the host owns. Each entry brackets the Heap itself (`enter`/`leave` inside, D10 c). |
| Function entry | `any.host_call(f, args)` | The host's call of an IR function `f` with an IR array `args`, bracketed like an entry. |
| Readers | `any.length`, `any.host_kind`, `any.host_units`, `any.host_units_length`, `any.host_raw_item`, `any.host_raw_key`, `any.function_length`, `any.host_frame_length`, `any.host_frame_item`, `any.host_big_count`, `any.host_big_sign`, `any.host_big_limbs` | Borrow an IR value and answer a scalar or a raw item that the host reads then forgets. Never bracket, never allocate. |
| Admission | `any.host_string`, `any.array_begin/push/seal`, `any.object_begin/push/seal`, `any.big_alloc`, `any.big_finish`, `any.host_dup`, `any.ir_object` | Build an IR value of a host value (D9 deep copy, D3 memo per pass); each answer is one owner, the host's. |
| Ownership | `any.forget` (IR drop of a host-owned owner), `heap.root`, `heap.hold`, `heap.unroot` | Give up an owner; keep one past recover (`hold`) or past a call (`root`). |
| Recovery | `heap.depth`, `heap.recover_to`, `heap.has_thrown`, `heap.take_thrown` | §5 R7. |
| Trap reason | `trap_reason`, a global, in a debug build only | Read after a trap with nothing thrown, with the `fjs.traps` section: §5 R8. |

The linker exports these under `any.*` / `heap.*` (`linkedAnyHostNames`,
`linkedAnyEntryNames`, `linkedHeapHostNames`); none is called by the
program itself through the host. `heap.enter`, `leave`, `note_throw`,
`recover` and `park` are exported too but are not the host's to call
([C4](#7-decisions)).

## 5. Rules

**R1. Identity.** A host function is its cell: the same function handed in
twice is two cells (`own` makes a new cell each time), and the same
function is the same value: `same_ref` compares the functions in the
cells, not the bits ([C7](#7-decisions)). Handed in and answered back, it
is the same cell, so the same bits. One
admission pass keeps a memo: a host object reached twice is one IR value
(`f(o, o)` sees `o === o`). Across passes there is no identity: two calls
with the same host object make two copies. An IR container that a host
callee was lent and answers comes back as the same IR value (dup of its
bits), and so does an IR function the host read and hands back
(`irFunctionOwner`). A host value read out of the IR is a fresh JavaScript
value per read, except IR functions, which keep one wrapper per bits while
borrowed.

**R2. Ownership transfer.**
- Host → program: an entry or `host_call` *borrows* its arguments (D2); the
  host still owns them after the call and drops them itself.
- Program → host: an entry's result is one owner, the host's. A
  `call` answer is one owner, the program's: the host copies what the
  callee answers into the IR (7e5), except a host function (one new owner
  of its cell) and an IR value the callee was lent (one more owner of it).
- `fn_text` answers one owner, the program's. `fn_dup` answers the owner it
  made. `fn_drop` takes one over.

**R3. Borrowing.** What the program lends the host (an argument array of
`fn_call`, the items read in it, a result the host takes) is valid until the
lender ends the scope: the end of `fn_call`, or the host's `drop` of the
result it took. A stale use of a borrowed IR function throws
(`an IR function handed back past its borrow`). The readers borrow their
argument and answer what they read; a raw item answered by
`host_raw_item`/`host_frame_item` is the host's to `forget` once read.

**R4. Duplication.** The program duplicates a host reference only with
`fn_dup`; the host duplicates an IR owner only with `any.host_dup` (during
admission). A bare `dup` of an IR box held by the host is not an owner: a
recount does not see the host's memory (host-held-roots.md: one root = one
owned count). So every IR owner the host holds past an entry is in the
root table (`hold`/`root`).

**R4a. What the host owns (S3, 2026-12-16).** `own(v)` answers one owner
that stays the host's until its `drop`, across traps, throws and
recovery: a copy value or a short string or bigint is its own bits; a
string, a bigint, an array or a plain object is admitted into the IR heap
in one deep pass (D9: items met twice in it are one value, a value that
holds itself is refused with what the pass made given back, a later
change of the host's value does not reach it, and two `own`s of one value
are two values) and held in a root entry that no call owns (`heap.hold`);
a host function is its cell, whose count `own` answered is kept. The
host's `drop` gives the entry or the kept count back. The contract host
makes no cell of a string, a bigint, an array or an object, and none to
learn whether a value is short; before `bind` it refuses a value that only
the IR heap holds, and it takes no first values (`contractFactory` refuses
them). An owner that the host was given, an entry's result or a thrown
value, it takes over with `take`, once each, and `drop`s like an owner of
`own`; `read` changes no owner and refuses an owner of the IR's that the
host does not hold. The bits alone do not tell a second read of an owner
from an entry that answers its argument (the same bits, one more owner), so
the host is told which: on the contract host, a host function's cell that
`take` took over is kept as `own`'s is (Codex on #4688, #4689). Proofs: [owners.proof.mjs](../../../fjs/ir/from_fast/link/owners.proof.mjs).

**R4b. Ownership invariants of `own`, `take`, `read` and `drop` (S3, ChatGPT's review 2026-12-16).**
Each one has a witness in [owners.proof.mjs](../../../fjs/ir/from_fast/link/owners.proof.mjs). Keys under `admission.` run on the contract host. The rest run on the contract host and on the test host. All of them run on the release and the debug paged heaps.

| # | Invariant | Witnesses |
|---|---|---|
| I1 | `take` takes over an owner that the host was given: an entry's result or a thrown value. It moves that owner's count into a root entry, or into a kept count for a host function's cell. It never makes a second owner. Each owner is taken once and dropped once. One more owner with the same bits, from an entry that answers its argument, is taken and dropped as well. | `readOwned`, `takeIdentity`, `admission.functionIdentity` |
| I2 | `read` acquires, transfers and releases nothing. It refuses an owner of the IR's that the host does not hold, so a result is always taken first. | `readOwned`, `admission.functionSameness` |
| I3 | A function keeps its identity. A host function is the same JavaScript function through `own`, `read`, an admitted container, and the `take` of a result that answers it. A function of the IR's is one JavaScript function for as long as the host holds it: `take`, every later `read`, and the `take` of one more owner with the same bits answer that one function. It stays callable until the last `drop`. | `admission.functionSameness`, `irFunctionSameness`, `admission.functionIdentity`, `admission.functions` |
| I4 | Returned and thrown values follow one rule. The host `take`s and `drop`s each one, and it outlives throws and recovery until that `drop`. | `thrownTaken`, `readOwned`, `takeIdentity`, the `call` helper used by every key |
| I5 | Recovery keeps every owner that the host holds: owners from `own` and from `take`, host functions and the IR's own values. It gives up only what the failed call abandoned, and leaves no Heap mark open. | `recovers`, `ownedOutlivesThrows`, `twoOwners`, `admission.functionOwner`, `irFunctionSameness`, `thrownTaken` |
| I6 | A failure leaves no owner half acquired. A refused `own` gives back what its admission made, whether it was refused for a cycle, a bigint past the limit or a full root table. A refused `take` gives back the owner it was given, so the caller has nothing to drop. Owners held before the failure stay the host's. | `admission.cycle`, `admission.partial`, `admission.rootRefused`, `rootRefused`, `takeRefused` (memory stays flat over rounds with no recount between them) |

Balance holds after every key. Root-table capacity is back at baseline (`capacity`), and so are the host's cells (`live()`). Memory does not grow over repeated rounds (`balanced`, `takeRefused`).

**R5. Release.** The host gives up an IR owner with `any.forget`, or with
`heap.unroot` of its entry and `any.forget` of the answer. A kept IR
function (`keepFunction`) is held (`heap.hold`) until its `release()`;
releasing it twice, or using it after, throws. FinalizationRegistry is only
a backstop (D4), never the release path.

**R6. Callback lifetime.** A host callee that the program calls
(`fn_call`) may call into the program again (an entry or `host_call`), to any
depth; each nested entry brackets itself. While it runs, the arguments it
was lent stay alive (borrowed by the outer frame). An IR function found in
a callee's answer is valid while the answering function is borrowed or
kept, and released with it (7e5c1, "tie it to the function that answered").
A kept IR function pins every host cell it reaches until its release, so a
host recover does not free a cell an IR closure captured.

**R7. Throws and recovery.**
- An IR throw puts its value in the Heap (`throw_value`, D6) and traps. The
  host sees a `WebAssembly.RuntimeError`, asks `heap.has_thrown`, takes the
  value with `heap.take_thrown` (one owner, the host's) and reads it in place.
- A host callee's throw is a JavaScript exception that unwinds the
  program's frames; the host keeps the value (`held`) and answers it from
  `thrown`.
- Before every entry from inside a callback, the host reads
  `heap.depth`; if the entry throws past frames it opened, the host calls
  `heap.recover_to(depth)` after reading the throw. At the top, a recover
  returns the Heap to depth 0: every owner born in the abandoned frames is
  freed, roots taken inside them are revoked, `hold` entries survive. The
  contract host's own `recover` does that (`recover_to(0)` where the depth
  is above 0) before it recovers its cells, so a host that loads a program
  with `loadProgram` needs no bracket of its own.
  An IR throw notes the admit count at the throw. Recovery then revokes
  only roots born after the call's mark and up to that count. A root the
  host takes after the throw survives.
- A throw while a throw is held is refused (`a throw after a throw`).

**R8. Trap text.** An IR misuse or a failed check is an `unreachable`. A
host import's refusal throws its own text (`fjs:l0 host: ...`).
- **A release build** traps bare: the host gets the engine's error with no
  reason, so a trap with no thrown value and no host text means "the
  program refused" and nothing more.
- **A debug build** (the emitter's `reasons`) stores its site's code in
  the exported mutable `i32` global `trap_reason` first, and the module's
  `fjs.traps` custom section ([codec](../../../fjs/ir/wasm/traps/module.f.js))
  gives each code's site: the function that holds the trap and its reason.
  Codes count from 1; 0 is none. A read of a guarded constant before
  `init` is a site of the reason `<constant> read before init`. The
  [loader](../../../fjs/ir/l0/host/load.mjs) reads them
  ([`reasonsOf`](../../../fjs/ir/wasm/traps.mjs)): a trap of `init`, of an
  IR function that the host calls, and of an export that the caller calls
  and passes through the loader's `trapped`, all with nothing thrown, is a
  `RuntimeError` whose message is `where: reason`, such as
  `string.length: not a value`, with the engine's error as its cause.
  Reading a reason sets `trap_reason` back to 0. No function of a module
  is named `trap_reason` (the checker refuses one). `--trap-reasons` makes
  a debug build: of the compiler in
  [compiler-wasm.mjs](./compiler-wasm.mjs), whose saved binary
  [compiler-wasm.run.mjs](./compiler-wasm.run.mjs) runs with the same
  texts, and of the programs in [benchmark.run.mjs](./benchmark.run.mjs).
- **Why release builds store nothing** (Sasha, 2026-12-19): any
  instruction before a trap's `unreachable`, a `global.set` or a call of a
  shared `trap(code)` alike, slowed 6 of the 10 benchmark programs by 3 to
  7% (`benchmark.run.mjs table B`, Node 26, medians of 8 runs), while as
  many bytes of `nop` cost nothing: V8 compiles a branch that holds only an
  `unreachable` as a cheap conditional trap. The code lives in a module
  global, not in the Heap's meta (Sasha, 2026-12-19): `init` sets the
  meta's address, so a trap site outside the Heap could not store a
  constant there. Reading the engine's stack (C3's option C) gives nothing
  on JavaScriptCore, which prints `at unknown` for a WASM frame.

**R9. The units of a string** (Sasha, 2026-12-28).
- **Out.** `host_units(s)` answers the address of the first of the
  `host_units_length(s)` units of `s`, where they lie in the memory, good
  for as long as the host's borrow of `s`. That address, and no other,
  tells the width of every unit of `s`: at a multiple of 8 each is one
  byte, a UTF-16 unit of at most `0xff`; at 4 past a multiple of 8 each is
  a UTF-16 unit of two bytes, low byte first. It is not asked of the
  address of a later unit, nor of the block's. A provider answers no other
  address, and a host refuses any other before it reads or writes there,
  whatever the count of the units.
- **Why it holds.** The Heap interface promises that `alloc` answers a
  multiple of 8, on every heap, in each path of its own, reuse and
  recovery among them, and the pipeline lays a static block at one, past a
  `data_base` that is one. A block's units start after its header: 8 bytes
  for units of one byte, 4 for units of two. So the width is a fact of the
  layout that the provider chose, and not of where a block happened to lie.
- **Which strings.** An empty string and any other that a short box holds
  are no block: a host decodes them from the bits and does not call
  `host_units`. A block of no units, which a host may admit, has a count of
  0, and its address tells a width that no unit is read by.
- **One place.** Any names the rule, `hostUnitAt`
  ([any](../../../fjs/ir/runtime/any/module.f.js)). The JavaScript host
  asks it in its one reader of strings, and the C host in `fjs_units`.
- **Which programs.** The stock strings answer units of two bytes alone. A
  WebAssembly module whose strings may have units of one byte says so by a
  fourth number in `fjs.layout`, 1. A host from before this rule takes
  three numbers and refuses that module when it loads it. A host with this
  rule reads the modules from before it, whose addresses are all at 4 past
  a multiple of 8. The C host's files are written out with each program,
  so a program and its C host are of one version.
- **In.** `host_string(n)` answers a string whose units the host writes at
  its `host_units`, always of two bytes, before the string is read. So that
  address is 4 past a multiple of 8, for a string of no units too, and a
  host refuses to write at another.
- **A refusal is of a broken provider.** No program and no value of a user
  leads to one. The JavaScript host throws, and writes no unit. It gives
  back the values that the same admission finished, and the arrays and
  objects it had begun, but not the string itself: `host_string` had
  answered it, and a provider that answers such an address is not asked to
  free it. The C host traps by `fjs_fail`, as at any failure of its own.
- No reader allocates, so a read of a string neither fails for memory nor
  moves it.

## 6. What the host still has that the contract leaves out

The [test host](../../../fjs/ir/host/js/test/module.mjs) implements the full L0 view for non-programs, over the contract host's core:
`make_string`, `make_bigint`, `sign`/`read_words`/`scratch` (Words),
`undefined`/`null`/`true`/`false`, `kind`, `to_f64`/`from_f64`,
`to_bool`/`from_bool`, `same`, `unit`, `dup`/`drop`, `kind_ref`,
the Containers builders, `make_function`/`frame`, `throw`, and
cells of kinds 4-7 (host strings, bigints, arrays, objects). The loader
offers no `fjs:l1-native` (no program imports it since 7d4): a module that
imports it fails to instantiate unless the proof passes those rows itself.
`Counting` still has `native?`, `trap?`, `made` and `fail`, which only the
NaNVM host used. None of these is part of §3.

Found while writing this note:
- **`keep()` absorbs pins.** `keep()` sets `kept` to each cell's count, so
  a pin that a kept IR function added (`pin(references, 1)`) becomes part of
  the snapshot, and the later `pin(references, -1)` lowers it when the IR
  gives the frame up. Probes of both orders (pin, `keep()`, a caught throw's
  `recover`, `release`; and `keep()`, pin, `release`) keep the host's value
  alive while the frame uses it and free it after: hard to read, but no
  failure was found ([C5](#7-decisions)).
- `entered` recovers only if depth grew; a callee that throws before any
  nested entry needs no recover, which R7 relies on.

## 7. Decisions

Each had a recommendation; Sasha's pick is marked.

- **C1. Scope of the contract.** A (recommended): programs only; the L0
  view rows stay in a test host that unit proofs of runtime modules use,
  marked as not the contract, and `make_string` with the emitter's literal
  path for modules with no Any stays there. B: every proof goes through a
  linked program, and the L0 view rows and kinds 4-7 go from the host
  (large: dozens of standalone proofs and goldens). C: split the counting
  host now into the contract host and a test view host (one more file, no
  behaviour change).
  **Picked 2026-12-14: A, with strict refusal**: a host refuses every row
  outside §3 unless it was made in test mode. C followed (S3, 2026-12-16):
  the rows of the L0 view are the [test host](../../../fjs/ir/host/js/test/module.mjs)'s
  code, over the contract host's.
- **C2. The `fjs:l1-native` fallback in the loader.** A (recommended):
  remove it, so a module that imports `fjs:l1-native` fails to instantiate
  (strict). B: keep it for tests. **Picked 2026-12-14: A.**
- **C3. Trap text.** A (recommended for this note): as R8, the host learns
  nothing of an IR refusal. B: a misuse stores a reason code in the Heap's
  meta before `unreachable`, and the host reads `heap.trap_reason` (one
  store per trap site, only on the failing path; a separate PR with a size
  and timing report). **Picked 2026-12-14: A**, with B planned; B is
  done for debug builds (2026-12-19), with the code in a module global
  rather than the Heap's meta: §5 R8.
- **C4. Host-visible exports.** A (recommended): the linker stops exporting
  `heap.enter`, `leave`, `note_throw`, `recover` and `park` (no host calls
  them), so the export list is §4. B: keep them for proofs. **Picked 2026-12-14: A.**
- **C5. `keep()` and pins.** A (recommended): `keep()` adds the current pin
  counts to what it records (pins and keep compose), with a witness proof.
  B: forbid `keep()` while a pin is live (throw). **Picked 2026-12-14: A**, a fix PR
  with a witness first. **Then (2026-12-14):** the witness found no failure
  (§6), so Sasha dropped the fix; no PR.
- **C6. Host throws.** A (recommended): as R7, a host callee's throw stays a
  JavaScript exception (D6). B: copy it into the Heap as an IR throw (a
  program could then see host throws the way it sees its own; no FJS
  `catch` needs it today). **Picked 2026-12-14: A**; reopen if FJS gets a
  `catch`.
- **C7. `frame` and `same_ref`.** A function of the host's has no
  frame, so Any's `frame` of one is misuse, not an import, in every case
  (recommended either way). For identity, A (recommended): `same_ref`
  joins §3, 10 imports, and R1 stays as written. B: the host keeps one
  cell per function (a map from function to cell), so bits compare and no
  import is needed; it costs a lookup at every admission of a function.
  **Picked 2026-12-14: A**: `same_ref` is the 10th import; `frame` of a
  host function becomes misuse.

## 8. The rename

Sasha picked the names on 2026-12-14. A program imports module `fjs:host`.
The host function rows are `fn_dup`, `fn_drop`, `fn_length`, `fn_text`,
`fn_call`, `fn_same` and `pow`. `memory`, `table`, `data_base` and `table_base`
keep their names. The JavaScript host is `fjs/ir/host/js/`, and its maker
is `jsHost`. The L0 view rows of a module that is not a program stay on
`fjs:l0`. The rename changes names only. The host's rules move into FJS
separately ([the host's state](../../../fjs/ir/host/js/state/module.f.js)).

## 9. Follow-up PRs

Small, one step each, in this order:
1. C4: the linker stops exporting `heap.enter`, `leave`, `note_throw`,
   `recover` and `park`; proofs that need the Heap alone build it apart
   (#4587, Cursor).
2. C1, C2 and C7: a host refuses every row outside §3 unless it was made
   in test mode; the loader drops the `fjs:l1-native` fallback; programs
   stop importing `frame` (claimed in #4588, Cursor).
3. The rename of §8, after #4588 (it touches the same files).
4. C1's option C: step 1, the contract host `jsHost` and the test host
   `jsTestHost`, and step 2, the view rows' code in the [test
   host](../../../fjs/ir/host/js/test/module.mjs), are done (S3, 2026-12-16);
   C3's option B is done for debug builds, which `--trap-reasons` makes
   (§5 R8).
