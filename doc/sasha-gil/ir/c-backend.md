# The C backend of Code IR

Proposed (2026-12-21, nothing decided). The owner chose C as the second
backend after WASM. This note is its design. The choice and the
measurement behind it are in [second-backend.md](./second-backend.md).
It says where the emitter plugs in and how each IR construct becomes C,
then covers memory, traps, calls, the host in C, the toolchain, risks and
tests. It ends with open choices (C1–C10), each with a recommendation,
and an order of PRs. No code is written until the owner picks the choices.

Facts about the IR come from main at `d741ecc`.

## Goal and milestones

The goal is a C translation of any checked program that computes the
same bits as its WASM translation, at native speed, built by an ordinary C
compiler. Three milestones, each a witness that compares answers:

| Milestone | Witness |
| --- | --- |
| M1: every emitter proof program and the benchmark run as C | same result bits as WASM on V8, for each program |
| M2: a CLI program (effects) runs as C | same output and exit code as on Node |
| M3: the compiler built through C compiles `fjs/stable.f.js` | output byte-identical to Node, as the WASM self-compile was ([compiler-wasm.md](./compiler-wasm.md)) |

M3 is "self-compile via C". The compiler being built is the FJS CLI of
`fjs/stable.f.js`, the same program the WASM self-compile built.

## Where the emitter plugs in

The pipeline stays as it is up to the checked module
([compilation guide](../../../fjs/ir/guide/compilation.md)): lower, link
the runtime, inline, lifetime, check. The WASM emitter then turns
`Checked` into the AST of `fjs/media/wasm`. A C emitter would sit beside
it:

```
normalized FAST -> lower -> link -> inline -> lifetime -> check
                                                           |-> emit (WASM AST) -> binary writer
                                                           '-> emitC (C files) -> cc
```

- **Code:** `fjs/ir/c/module.f.js`, written in FJS, like the WASM
  emitter. It answers text (a list of files), so the compiler stays pure
  and can still build itself.
- **Driver:** `doc/sasha-gil/ir/compiler-wasm.mjs` gets `--target c`.
  It writes the C files and runs nothing. A separate build script, or
  the person, runs `cc`.
- **Shared with WASM:** scalar words and signedness (`width`, `signed`,
  `compareIn`), the literal and site collection, and the layout numbers
  (data, scratch, table entries). These move from `fjs/ir/wasm` to a
  target-neutral module the two emitters import, one export at a time,
  as each slice needs them (choice C1).

## How each construct becomes C

The rules follow the WASM emitter's module comment, one for one, so the
two outputs can be compared construct by construct.

| IR | WASM today | C |
| --- | --- | --- |
| range in 32 bits | `i32`, `_s`/`_u` by sign | `uint32_t` or `int32_t` |
| range in 64 bits | `i64` | `uint64_t` or `int64_t` |
| `add`, `sub`, `mul` | the word's, modulo its size | the same, always computed in the **unsigned** word and cast back, so signed overflow, which is UB in C, never occurs |
| shifts, `div`, `rem` | the instruction | unsigned shifts, a signed `>>` written as an explicit arithmetic shift; `div` and `rem` keep the checker's guards |
| comparison | in the word `compareIn` picks | the same word and signedness, via explicit casts |
| `f64`, `f64c` | `f64` | `double`; bits read and written with `memcpy` into `uint64_t`; `canon` as in WASM |
| `trunc_sat` | saturating truncation, then `select`s | a helper that tests the bounds first: an out-of-range `double` to integer cast is UB in C |
| `bool` | `i32` 0/1 | `uint32_t` 0/1 (not `_Bool`, to keep one carrier) |
| product | one local per field, multi-value results | one C local per field, named for it; a multi-value result is a `struct` per result shape (choice C5) |
| sealed type | its carrier | its carrier, `uint64_t` for `any` |
| `let` | a local | a local |
| `match` of `bool` | `if` | `if`/`else` |
| `match` of a sealed type | `kind` call, `if` chain | `kind` call, `if` chain, or `switch` where the arms are many |
| `block`, `br` | `block`, `br` | a label after the block; `br` assigns the block's result locals and `goto`s the label |
| `loop` with parameters | `loop` over locals | locals; a `br` to the loop computes every next value into temporaries, assigns them, then `goto`s the head |
| `call` | `call` | a direct C call |
| `code(f)`, `call_ref` | `i32` table index, `call_indirect` | `uint32_t` index into a static table of function pointers, cast to the signature at the call (choice C6) |
| `trap` | `unreachable` | a call of a `noreturn` trap function (see [Traps](#traps-and-throws)) |
| constant | global, set by `init` | static variable, set by `init` |
| string literal | global, set by start; static blocks in the data segment | static variable set by start, static blocks in a `static const` array copied into memory at start |
| L0 `Memory` loads and stores | `i64.load` and the like | `memcpy` from `mem + offset` (choice C3 for checks) |
| `memory.grow`, `size`, `copy` | the instructions | see [Memory](#memory) |

**The IR is a tree of expressions; C needs statements.** The emitter
writes each term into named destination locals (A-normal form): a
`match`, `block` or `loop` assigns its result locals on each path, and an
operator's operands become locals first where they hold control flow.
C leaves the order in which a call's arguments and most operators'
operands are evaluated unspecified, while the WASM emitter's `sequence`
evaluates them in order (and a proof in `fjs/ir/wasm/proof.f.js` relies
on the callee being evaluated before the arguments). So an operand that
may trap, fail, call a function or touch Memory is bound to a temporary
first, in order. Only pure operands (locals, literals, arithmetic that
cannot trap) stay nested C expressions. This is the one structural
difference from the WASM emitter, which leaves values on the stack.

**Floating point must not change bits.** The build uses `-ffp-contract=off`
(no fused multiply-add) and no `-ffast-math`. Otherwise a number in the
compiler's output could differ from Node's, and M3 compares bytes.

## Where C can beat WASM

The [measurement](./second-backend.md#measurement-wasm2c-and-clang-2026-12-20)
gave about 2.5× over V8 with wasm2c, which keeps WASM's shape. These are
the gains that only an emitter of our own can take, roughly in order of
expected size. None is measured yet. Each is either in a slice below or
listed under "later".

1. **No crossing into the host.** On V8 every import call crosses between
   WASM and JavaScript, and every `i64` turns into a `BigInt` on the way.
   In C, the `fn_*` rows, admission and readers are plain C calls, and
   the effect runner reads results in place. callMany, all host calls,
   and the compiler's effects gain most (c4, c5).
2. **The IR's types become facts for the C compiler.** The checker knows
   the exact range of every integer, which arm of a sum a value is in
   after a `match`, and which functions cannot fail. C can say all of
   this. `__builtin_assume` (clang) or `if (!(lo <= x && x <= hi))
   __builtin_unreachable()` passes ranges on, so the optimizer drops
   redundant checks and narrows arithmetic. A trap function marked
   `noreturn` and `cold` moves every failing path out of the hot code. WASM
   carries only the word width, and V8 has to rediscover the rest (c1 for
   `cold`, ranges as a later slice, measured before it is kept).
3. **Heap blocks as structs.** Heap and the runtime modules declare their
   block layouts. The emitter can describe a block as a C `struct` with
   its alignment, so a field read is one load at a constant offset that
   clang can combine and keep in registers, instead of `memcpy` of a
   computed address. This needs care with C's aliasing rules: the buffer
   is read only through `memcpy` or through one `struct` type per block
   kind, and the build uses `-fno-strict-aliasing` until a proof shows
   that it is not needed (later).
4. **Products and records stay in registers.** A product is already one
   local per field, and a product result is a small `struct` that clang
   and gcc return in registers. V8 supports multi-value too, but its
   register allocator is a JIT's. The gain here is in the optimizer, not
   in a new form (c2).
5. **Constants known at compile time.** A literal, a static string block
   and every constant that `init` computes from literals alone can be a C
   initializer, so clang folds it. In WASM they are mutable globals that
   `start` and `init` set, which the optimizer cannot see through (c2 for
   literals, constants later).
6. **Whole-program optimization.** clang sees every function at once:
   inlining past the IR's own inline pass, constant propagation across
   calls, dead code removal, and, later, LTO across the split files and
   profile-guided optimization from a benchmark run. V8 optimizes one
   function at a time, and only the hot ones.
7. **`match` dispatch.** A `match` of a sealed type with many arms can be
   a `switch` that clang turns into a jump table, or a computed `goto`
   (later).
8. **Wider operations.** `__builtin_clz`, `popcount`, and when ranges grow
   past 64 bits, `unsigned __int128` multiply and add with carry for the
   bigint limbs. WASM has the first two, but not the last (later, needs
   choice C7's compiler list).
9. **No JIT warm-up.** Ahead-of-time code is fast from the first call.
   V8 starts in Liftoff and tiers up. This matters for short CLI runs
   and for the compiler's start-up (instantiate + init took 32 s for the
   reference compiler under V8).

What does not change: the runtime's own algorithms. On 6 of 9 benchmark
programs plain JavaScript is still faster than the native build, because
the time goes into the NaN box, the heap and property lookups. Items 2
and 3 help there. The rest of that gap is runtime work, and it helps every
backend.

## Memory

The IR's addresses are `i32` offsets into one linear memory, as in WASM.
In C the memory is one buffer, `uint8_t *mem`, with its size in pages. A
reference stays an offset, so the NaN box and every runtime module stay
unchanged ([pointer-width.md](./pointer-width.md#decision), option A).

- **Loads and stores** are `memcpy` of 1, 2, 4 or 8 bytes. clang and gcc
  turn each into one instruction. The C backend requires a little-endian
  host, checked by a static assertion.
- **`grow`** reserves address space once and commits pages as the program
  grows (choice C3). Because the IR keeps offsets and never pointers,
  even a `realloc` that moves the buffer would be correct; reserving
  just avoids the copy.
- **Bounds.** The [wasm2c measurement](./second-backend.md#measurement-wasm2c-and-clang-2026-12-20)
  showed that an explicit check on each access costs most of the native
  gain, while guard pages cost nothing. With 32-bit offsets, reserving 4
  GiB plus a guard region makes every offset either inside the memory or a
  hardware fault. So release builds get memory safety equal to WASM's at
  no cost, on 64-bit hosts with `mmap` or `VirtualAlloc`. Debug builds add
  explicit checks that trap with a reason (choice C3).
- **`copy`** checks the whole source and destination ranges against the
  current size first, in release builds too, then calls `memmove`. WASM's
  `memory.copy` checks both ranges before it writes anything, and traps on
  an out-of-range offset even when the length is zero. Guard pages alone
  would let `memmove` write part of the destination before the fault, and
  would not catch a zero-length copy. The check is one compare per copy,
  not per byte.

## Traps and throws

In WASM a trap unwinds to the host, and the host then asks
`heap.has_thrown`, takes the thrown value, and calls `heap.recover_to`,
which recounts from the roots ([host-contract.md](./host-contract.md)
R7). Nothing in the program needs destructors, so in C the host's entry
only has to regain control.

- **Recommended: `setjmp` at each host entry, `longjmp` from the trap
  function.** Each export that the host calls is wrapped: push a
  `jmp_buf` on a small stack, `setjmp`, call the body, pop. A trap
  stores its site code (debug) and `longjmp`s to the innermost entry.
  Nested entries, a host callback that calls back into the program, push
  their own `jmp_buf`. The cost is one `setjmp` per entry call, not per
  IR call.
- **Alternative: a failure flag.** The checker already marks each
  function that may fail (`CheckedFn.fails`). The emitter could return
  normally from a trap with a flag set, and test the flag after each call
  of a function that may fail. This is portable and needs no
  `setjmp`, but it costs a branch after every such call, and most
  runtime calls may fail.
- **Trap reasons.** A debug build keeps the site table, the `fjs.traps` section of
  [host-contract.md R8](./host-contract.md#5-rules), as a static C array,
  and the trap function stores the code in `trap_reason` before it
  jumps, as the WASM debug build does. A release build stores nothing.
- **Hardware faults** in release (a guard-page hit) become a trap through
  a signal handler that `siglongjmp`s, or, more simply at first, end the
  process with a message (choice C2).

## Calls and the function table

- **Direct calls** are C calls. Every IR function becomes a C function
  with fixed-width parameters, and a product result returns a `struct`.
- **`code` values cross the heap.** A function block of the IR heap
  stores its code's table index, so `code(f)` stays a `uint32_t` index,
  with the same `table_base` arithmetic as WASM. The table is a static
  array of `void (*)(void)`, filled at compile time, and `call_ref` casts
  the entry to the signature that the checker gave it. The checker does
  not prove that the entry exists or has that signature: `code_at` only
  bounds its index to `u(31)` (`codeAtType` in the checker), and WASM's
  `call_indirect` checks both at run time today. So every `call_ref`,
  release builds included, checks the index against the table's size and
  a signature id stored per entry, and traps on a mismatch. That is one
  compare per indirect call. Dropping it would need a proof of the entry.
- **Tail calls.** None are needed today: the WASM emitter emits no
  `return_call`, and loops are explicit. If the IR gets a tail call form
  later (mutual recursion that is not a loop, or a state machine of
  functions), C spells it `[[clang::musttail]] return f(...)`. clang has
  had it since clang 13. GCC 15 accepts the same attribute, with fixes
  still landing in 15.x ([second-backend.md](./second-backend.md#c-recommended)).
  Both refuse to compile a call they cannot make a tail call, so the
  guarantee is checked at build time. WASM's twin is `return_call`.
- **Stack.** The C stack replaces V8's. Deep recursion in the compiler
  (recursive descent and the FAST passes) needs a large stack: the host
  runs the program on a thread with a stack size it sets (for example
  256 MiB), and the default is an option of the host, not of the program
  (Bun already needed a deeper stack than Node: compiler-wasm.md,
  "Self-compile").

## State: globals, init and start

WASM keeps the memory, the table and the globals in an instance. In C:

- **Recommended: static state, one program per process.** Memory base and
  size, constants, literals and `trap_reason` are `static` variables of
  the generated code. This is the simplest form and the fastest, and the
  compiler and CLI need nothing more.
- **Alternative: an instance struct** passed to every function, as wasm2c
  does, which allows several programs in one process.
- `start` (literals) and `init` (constants) become C functions that the
  host calls once, in that order, as the loader does today.
  `data_base`, `table_base` and the layout numbers become compile-time
  constants of the generated code: there is no loader to choose them.

## The host in C

Today's JavaScript host does three jobs; the C host does the same three,
as a small library next to the generated code (`fjs/ir/c/host/`).

1. **The contract imports** ([host-contract.md §3](./host-contract.md#3-imports-what-a-host-provides)).
   `memory`, `table`, `data_base`, `table_base` become the static state
   above. The six `fn_*` rows take host functions, which in C are C
   callbacks registered by the embedder. The compiler's CLI hands the
   program no host function (its options are plain data), so for M1 and
   M3 these rows can trap with "no host functions in this host". Real
   callbacks come in their own slice.
2. **Admission and readers.** A C API over the program's `any.*` exports:
   build an IR value from C data (numbers, UTF-8 strings converted to
   UTF-16, arrays, objects, bigints through `big_alloc`), and read a
   result (kind, length, units, items, keys, bigint limbs). This mirrors
   `admitHostObjects` and `irReader` in
   [host/js/module.mjs](../../../fjs/ir/host/js/module.mjs), with the
   same ownership rules: a deep copy at entry (D9), `take`, `forget`,
   `hold` and `unroot`.
3. **The effect runner.** The CLI's `main` answers an effect: a command,
   its payload, and a continuation that is an IR function. The C host
   reads the command, performs it, admits the answer, calls the
   continuation through `any.host_call`, and gives back each step as
   `fjs/ir/host/js/run.mjs` does (one root per step, #4801). Only the
   commands that the compile run uses are needed for M3. Those are
   file reads and writes, directory reads, module resolution and logging,
   to be counted from a JS run before the slice starts. Each is a small
   POSIX function. Windows (clang or MinGW gcc) would need Win32 versions, which are not planned yet.

The embedder sees one generated header, `program.h`: `fjs_start`,
`fjs_init`, each entry as `uint64_t f(uint64_t, ...)`, and the host
library's admission, reader and effect functions.

## Output size, compile time and the toolchain

- **Size.** wasm2c turned 116 KB of `.wasm` into 1.38 MB of C. At the
  same ratio the 29.9 MB reference compiler would be about 350 MB of C.
  Our own emitter writes less, since it has no instance struct or stack
  machine to spell: 93 MB (c6).
- **Split into files.** The emitter writes the functions into N
  translation units plus one shared header of prototypes, types and
  externs, so `make -j` or a script compiles them in parallel (choice C9).
  Hot runtime functions that are inlined today stay inlined: the IR's
  inline pass runs before the emitter. LTO still gains 12–19% (c7).
- **Huge functions.** V8 refuses a function body over 7,654,321 bytes.
  clang has no such limit, but its -O2 passes grow faster than linear on
  very large functions. The adaptive inline bound (decided 2026-12-17)
  gets a C-specific threshold in bytes of C, measured in the M3 slice,
  and stays a command-line option.
- **Compilers.** clang and gcc, both supported; MSVC is not planned
  (choice C7, decided). C11 plus what both accept (`noreturn`,
  `__builtin_expect`, `__builtin_assume` behind a macro, `musttail`).
  When the IR admits ranges past 64 bits, `unsigned __int128` is
  available on both. Until the c4 benchmark picks a default, clang is the
  reference, since it beat gcc on 6 of 9 programs under wasm2c.

## Tests

- **Golden text proofs** in `fjs/ir/c/proof.f.js`, written in FJS: for each
  construct, the C that the emitter writes for a small checked module, as
  the WASM proofs print WAT today. They need no C compiler and run on
  every CI job.
- **Run proofs** in a host `proof.mjs`: emit C, compile it with the system
  compiler, run it, and compare result bits with the same module on V8.
  This runs an external tool, so it needs the owner's approval first
  (AGENTS.md §6; choice C8).
- **Three-way witnesses** at each milestone: the benchmark programs give
  the same bits as JS = WASM = C (M1), a CLI program the same output (M2),
  the compile of `fjs/stable.f.js` the same bytes (M3).
- **Debug builds** turn on memory checks, trap reasons and the
  table-signature check, and are what the run proofs use. A release build
  is checked only at the milestones.
- **clang against gcc.** The run proofs build with both. The C the
  emitter writes has no undefined behavior by construction, so two
  compilers that disagree on a result point at a place where it does.
- **wasm2c as a free differential check:** the same module through
  `emit` and wasm2c is a second C translation, so a mismatch between our
  C and wasm2c's points at one of the two emitters.

## Open choices

| # | Choice | Options | Recommended |
| --- | --- | --- | --- |
| C1 | What the C emitter reads | **A** the checked IR, as a second emitter, sharing target-neutral helpers with WASM; **B** the WASM AST, as our own wasm2c; **C** first split the WASM emitter into a shared low level and two spellings ([type-system.md](./type-system.md#emitting-wasm-and-rust-from-the-same-module)) | **A**: it reads the same types as WASM and needs no refactor first. B stays WASM-shaped (wasm2c already is that witness). C is the long-run form, and can grow out of A's shared module when a third target comes |
| C2 | Traps and throws | **A** `setjmp` per host entry, `longjmp` from the trap; **B** a failure flag tested after each call that may fail; **C** abort the process, no recovery | **Decided (owner, 2026-12-22): A**, with the catch point owned by the host (`fjs_catch`), a fault in the memory's addresses as a trap and others handed on, and debug as an option of `emit`. It is the WASM model, costs one `setjmp` per entry, and keeps R7 recovery |
| C3 | Memory bounds | **A** reserved 4 GiB plus guard pages in release, explicit checks in debug; **B** explicit checks always; **C** no checks in release | **Decided (owner, 2026-12-21): A.** Safe like WASM at no cost (the measurement); B is the fallback for 32-bit hosts. C trades safety for nothing, given A |
| C4 | Program state | **A** static, one program per process; **B** an instance struct | **Decided (owner, 2026-12-21): A.** Simpler and faster; nothing needs two programs in one process yet |
| C5 | Product results | **A** a `struct` per result shape; **B** out-parameters | **Decided (owner, 2026-12-21): A.** clang and gcc return small structs in registers |
| C6 | `call_ref` | **A** a static table of function pointers, cast at the call, index and signature checked in every build; **B** a `switch` dispatch per signature | **Decided (owner, 2026-12-21): A.** one indirect call, as `call_indirect` |
| C7 | Compilers | **A** clang and gcc on Linux and macOS, MSVC later; **B** MSVC from the start | **Decided (owner, 2026-12-21): clang and gcc, both supported; MSVC is not planned.** Two compilers also check each other (see [Tests](#tests)). The default compiler is picked by the c4 benchmark: clang 20+ against gcc 15, at `-O2` and `-O3`, with and without `-march=native` |
| C8 | Run proofs in CI | **A** run proofs that call the system C compiler, required on jobs that have one; **B** golden text proofs only | **Decided (owner, 2026-12-21): A.** Golden text alone cannot show that the C computes the right bits; [`fjs/ir/c/proof.mjs`](../../../fjs/ir/c/proof.mjs) builds with each of clang and gcc that a job has |
| C9 | Output files | **A** N translation units plus a header, N an option; **B** one file | **Built as A** (c6), as recommended: one file cannot build in parallel. `emit` still writes one, for small programs |
| C10 | Host functions (`fn_*`) | **A** trap until a slice adds C callbacks; **B** C callbacks from the first host slice | **A**: neither the benchmark (except callMany) nor the compiler CLI hands the program a host function |

## Order of work

One stacked PR per slice, each with its proofs. The estimate assumes the
owner picks the recommended options.

| Slice | Content | Done when |
| --- | --- | --- |
| c1 | Emitter skeleton: integer ranges, `f64`, `bool`, `let`, operators, `match` of `bool`, `block`/`br`, `loop`, direct calls, `trap` as abort; golden text proofs; the shared helpers module | the first-slice WASM emitter proofs have C twins with the same answers |
| c2 | Struct results (once the checker takes them), sealed types and `kind`, `code`/`call_ref` table, constants and `init`, literals, start and the data segment, L0 `Memory` and the reserved buffer | every emitter proof program runs as C |
| c3 | `setjmp`/`longjmp` entries, throws, `has_thrown`/`take_thrown`/`recover_to`, debug trap reasons, debug memory and signature checks; the recovery proofs ported | the recovery and trap-text proofs pass on C |
| c4 | C host library: admission, readers, `program.h`; the benchmark runner in C | M1: benchmark bits equal V8's; timings beside V8 and wasm2c |
| c5 | Effect runner for the CLI's commands, step release, large stack thread | M2: a small CLI program gives the same output as on Node |
| c6 | Driver `--target c`, multi-file output, build script, C size threshold for adaptive inlining | M3 stage 1: the compiler builds through C and initializes |
| c7 | Compile `fjs/stable.f.js` with the C-built compiler | M3: byte-identical to Node |
| later | `fn_*` callbacks (callMany), instance struct if needed, wide integers | as needed |

Status of c1 (2026-12-21): the emitter is
[`fjs/ir/c`](../../../fjs/ir/c/module.f.js), with golden text proofs.
Products inside a body came with it, since a product is its fields'
values; the checker takes no parameter and no result of more than one
value yet, so no `struct` result is needed. Shift counts need no mask: the
checker's ranges keep a count below its word's width. `sqrt` and `fabs`
are `__builtin_sqrt` and `__builtin_fabs`, which still call libm at `-O0`,
so a build links `-lm`. Checked outside CI on the modules of the WASM
emitter's proofs that c1 takes (`samples`, `corners`, `bits`, `narrowing`,
and the scalar functions of `loops` and `records`) and the proof's own
`extras`: 5,100 calls, each with the same answer from V8 running the WASM
emitter's code and from the C built by clang 18 and gcc 13 at `-O0` and
`-O2`, traps included.
Since C8 was decided, [`fjs/ir/c/proof.mjs`](../../../fjs/ir/c/proof.mjs)
runs the same comparison in CI, at `-O2`, on every job that has clang or
gcc, Windows aside.

Slice c2 comes in three parts, so that each waits only on its own
choices: **c2a** sealed types, `seal`/`unseal`/`release`, a `match` of a
sealed type through its `kind`, and calls of interfaces as `extern` C
functions that the host defines; **c2b** constants and `init`, `code` and
`call_ref` (C4, C6); **c2c** L0 `Memory` and the reserved buffer, string
literals, `start` and the data segment (C3). The checker still takes no
result of more than one value, so no part needs a `struct` result (C5).

c2b: a constant of the module is a `static` per scalar, which `fjs_init`
sets in order, with a `ready` flag where it is guarded, or a `static
const` where its value is known before the program runs; a constant of an
interface is an `extern const`. A code value indexes `fjst_code`, the
functions whose code the module takes, and every `call_ref`, release
builds included, checks the index and the signature number in
`fjst_signature` before it calls. `fjs/ir/c/proof.mjs` runs `guarded`,
`trapSites` and its own `pointers` (out-of-range and wrong-signature
`code_at` calls included) against WASM.

c2c: the memory is the program's own (C3 A, C4 A). `fjs_start` reserves 4
GiB plus a guard page with `mmap` (`PROT_NONE`), makes the pages of the
data segment touchable with `mprotect`, copies the segment to `data_base`
(`0x100`, as the counting host's), and sets each string literal's static
to the result of the type's maker, the host's, unless the literal is a
constant: packed bits, or a static tag ORed with a block's address.
`grow` makes more pages touchable, so an address past the memory faults with no check in the code. `copy` checks
both ranges first. The proofs run `addressing`, `outside` (addresses past
the memory, a zero-length copy past it included) and `packed` (short and
block literals, and every byte of the segment) against WASM with a memory
of one page. With c2, every construct of the checked IR has a C form; the
WASM emitter's proof programs that import more of L0 than `Memory` need
the C host of c4 to run.

c3: traps reach the host (C2 and its three follow-ups, decided by the
owner 2026-12-22, all A). The host owns the catch point: before each call
into the program it sets `fjs_catch` to a `sigjmp_buf` it `sigsetjmp`ed,
and puts the one before back after the call, so a host function that
calls into the program again catches that entry's traps itself. A trap
keeps its site's text in `fjs_trap_reason` and `siglongjmp`s there; with
no catch point set it prints the text and aborts. A host function fails by
`fjs_fail(why)`, the same way. A fault (`SIGSEGV`, `SIGBUS`) at an address
in the reserved memory is a trap, by a handler that `fjs_start` installs;
any other fault goes to the handler that was there before. A stack
overflow is such a fault and ends the process: c5 settles it with the
stack size. A debug build is an option of `emit`, as in WASM: it checks
each address of a load and a store first, so a load whose value nothing
uses traps too, which a C compiler may drop in a release build. The
release text keeps each trap's site text, as c1 did: it costs nothing
outside the cold path. The proofs compare the trap texts of `trapSites`
and of a guarded constant read before `init` with a debug WASM build, run
the memory modules in both builds, check both paths of the fault handler,
and run the client of the WASM recovery proof with a C host (nested
entries, a failing host, a trap inside a callback) against WASM with a
JavaScript host.

c4: the C host, [`fjs/ir/c/host`](../../../fjs/ir/c/host/host.h), and
the benchmark as C, [`benchmark.c.run.mjs`](./benchmark.c.run.mjs). The
emitter names an export that is no C identifier `fjsx_` and its name
encoded (`fjsx_any_2e_host_5f_kind`), and `header` writes the module's
`program.h`: its entries and what the host gives. The program needs only
the five `fn_*` rows of the contract from the host; the memory, the table
and `data_base` are its own. The host admits numbers, strings, bigints,
arrays and objects over the program's `any.*` builders and roots them,
writes an answer as text that two hosts compare (a string's units, short or
of the heap, a long bigint's limbs, else bits), and traps in every `fn_*`
row (C10 A), so `callMany`, which takes a function of the host, is left
out. M1 holds for the other nine programs: each answers the bits of its
JavaScript answer with clang and gcc at `-O2` and `-O3`. First times (4
shared cores, noisy; the WASM column also reads each answer into
JavaScript, the C columns only forget it): the best C build takes 0.07 to
0.40 of WASM on V8's time (`fib` 53 ns against 723 ns, `sumTo` 5.1 µs
against 24.2 µs, `readFields` 471 µs against 1.48 ms). JavaScript itself is
still faster on the programs that build strings and objects. No build wins
everywhere: gcc -O3 is best or near it on most programs, clang -O2 on
`readFields`. The owner picked all three c4 choices on 2026-12-22: the
`fjsx_` names, traps in `fn_*` for now, and a wasm2c column where `wasm2c`
is on the PATH. That column builds the same `.wasm`, as wasm2c (wabt 1.0.39)
writes it, with the same C host and driver, through a `program.h` that
names wasm2c's exports as `fjs/ir/c` does. Our C takes 0.74 to 1.25 of
wasm2c's best time (`sumToAny` 0.74, `shortOps` and `bigSum` 1.2), so for
now the two are level: both run the same runtime, which takes most of the
time, and the gains that only our emitter can reach
([Where C can beat WASM](#where-c-can-beat-wasm)) are still to come.

c5: the effect runner of a CLI program,
[`fjs/ir/c/host/effects.h`](../../../fjs/ir/c/host/effects.h), and its
`main`, [`main.c`](../../../fjs/ir/c/host/main.c). The commands are the
ones that the compile of `fjs/stable.f.js` performs on Node, counted on
2026-12-22 (`resolveFileModule` 1,791 times, `readWhole` 172, `writeBytes`
29, `mkdir` and `writeFile` once), and `write`, `readFile` and `readdir`,
which a CLI writes to its streams with and the proof uses; `all` runs its
effects in turn. Each is a POSIX call and fails as Node's runner does, with
Node's code and message (libuv's words for the common errors). On
2026-12-28 the host gained the commands of `fjs-preview cas`: `readBytes`,
`access`, `stat`, `rename`, `createExclusive`, `writeExclusive`, `now`,
`randomInt`, `homedir` and a recursive `readdir`. A command
that the host lacks fails the run rather than answer `NotImplemented`. A
continuation is called through `any.host_call`, and each step gives back
the one before it as soon as the next starts, as the WASM runner's steps do
(#4801). The program runs on a thread whose stack is `FJS_STACK_MIB` MiB,
4096 by default, behind a guard page; the program's fault handler runs on
an alternate stack, so a stack overflow reaches `main`'s handler, which
says so and exits with 134. `engine` is `node`, the command set that the
host performs. M2 holds: the CLI proof,
[`cli.f.js`](../../../fjs/ir/c/host/cli.f.js), writes the same output and
exit code with clang and gcc as on Node, and so do its runs where a file or
a directory is missing. The same slice reads a value that `fjs_init`
throws (`fjs_thrown`), as #4924 made the JavaScript loader do, where a bare
trap came through before.

Status of c6 (2026-12-22): `emitUnits` writes a program as
several files: `program.internal.h`, which declares the state and every
function and holds the helpers; `program.c`, which owns the state, the
table, `fjs_start` and `fjs_init`; and up to N units of functions, in the
module's order, of about the same size. Every run proof of the emitter
compares such a build too. [`build.mjs`](../../../fjs/ir/c/host/build.mjs)
compiles the units at once with the C host and links them, and
[`compiler-wasm.mjs`](./compiler-wasm.mjs) `--target c` writes them:

```sh
node doc/sasha-gil/ir/compiler-wasm.mjs --target c --out DIR --cli fjs/stable.f.js
node fjs/ir/c/host/build.mjs DIR --cc clang --out compiler
./compiler compile fjs/stable.f.js c.f.js
```

M3's first stage holds: the compiler of `fjs/stable.f.js`, lowered once at
the inline bound of 5,000 nodes (97 minutes), is 93 MB of C, 4,431
functions in 61 units and `program.c`. On 4 cores, with `-O2`, clang 18 builds it in 73 s
and gcc 13 in 85 s (gcc with other programs running beside it), to 8.3 MB
and 8.7 MB. Both start in about 2.5 s, nearly all of it `fjs_init`, and
compile a one-line module to the same bytes as Node.

The bound on a function's C (`--budget`, in characters) is 10,000,000, past
the largest function there and in the second stage of c7, so neither needs
a second round. Each
large function compiled alone:

| Characters of C | clang 18 | gcc 13 |
| ---: | ---: | ---: |
| 4,096,646 | 37.6 s | 8.9 s |
| 2,024,840 | 3.7 s | 3.0 s |
| 1,284,865 | 6.5 s | 2.7 s |
| 1,032,458 | 0.9 s | 1.1 s |
| 494,309 | 0.7 s | 1.0 s |

Only the largest one costs clang more than its share, and a second round
of lowering to split it would cost more than the 30 s that it saves.
`program.c`, whose `fjs_init` evaluates every constant of the compiler, is
the other long file (33 s in clang).

Status of clang's time (2026-12-27): much of it was the emitter's own
doing. Each local was zeroed at the top of its function, a million of them
in the compiler, and the time of clang's SROA pass grows as the square of
these in one function. A local now has no value where it is declared, a
call that does not return is followed by `__builtin_unreachable()`, and
`fjs_init` calls functions of about 500 statements each. Clang finds no
local that a path may read before it sets it, and the host proofs ask it
for that. `make -j4 CC=clang` on the compiler's C went from 91 s to 67 s
with LTO, and from 51 s to 31 s without, one run each. The program is as
fast as before: 337 s against 344 s of processor time for its own build on
one core, means of four runs each, side by side.

Status of clang's time (2026-12-28): with LTO most of it went to copies of
the runtime's small functions, `any_drop` above all, in the largest
functions. 236 of the compiler's 7,565 functions have more than 100,000
characters of C and 57% of the text, but 23% of what runs outside the
runtime. The emitter marks such a function `FJSH_LARGE`, which is clang's
`minsize`. `make -j4 CC=clang` went from 124 s to 92 s, means of two runs
each in turn; without LTO it stays at 36 s. The program's own build is about
2% slower, 236 s against 231 s, medians of four runs whose ranges overlap,
and a small build 7%. `make pgo` leaves the mark out, since a profile tells
what runs; it counts with a program built without LTO, and its link takes
functions for hot calls three times larger than for others, not ten: 198 s
in place of 249 s, one run each, for a program as fast. Making every
function but the runtime's small saves more, a link of 29 s, but the
program is 20% slower.

Status of c7 (2026-12-22): M3 holds. The clang build above compiled
`fjs/stable.f.js` in 100 min 35 s on one core, with the default stack, to
the same 1,271,515 bytes as Node (sha256 `c9512f82…`), on the first
attempt. Its resident memory was 141 MB in each sample after the first
half hour. Node 22 took 14 min 6 s for the same compile on the same
machine, so the C build is 7 times slower than Node. The WASM self-compile
took 13,385 s under Bun (2026-12-20, another tree and run). These are
single runs, with other programs running beside them. Samples of the
running program's stack showed no single hot spot: they fell in memory,
drops, arrays and property lookup, as the WASM profile did.

The compiler also reproduces itself (2026-12-23): its output above, one
file, was lowered (4 h 15 min on Node) to 138 MB of C, gcc built that with
LTO and PGO in 4 min 15 s, and the build compiled `fjs/stable.f.js` in
62 min 50 s to the same bytes again, in 140 MB of memory. So a further
stage would start from the same input. It starts in 8 ms, not 2.1 s,
because its source has the constants already evaluated. The run took the C
of the first round of lowering: the bound was still 5,000,000, one function
has 7,531,015 characters, and a second round had not ended after 75
minutes, so the bound was lifted in the running driver, by a debugger, and
then raised here.

`fjs/stable.f.js` has no lowering to the IR and no C emitter, so Node still
runs those steps, by `compiler-wasm.mjs`.

The runtime's small functions stand in one unit and most of their callers
in others, so `build.mjs` links with LTO by default (`--no-lto` leaves it
out; the builds and times above are without it). `--pgo ARGS` builds twice,
the second time for what the program ran, given `ARGS`. The compile of
`fjs/compiler/tokenizer/module.f.js`, where Node takes 23 s, by the
compiler built each way, in seconds:

| Compiler | `-O2` | LTO | LTO and PGO |
| --- | ---: | ---: | ---: |
| gcc 13 | 149.7 | 120.8 | 99.1 |
| clang 18 | 153.6 | 134.7 | 109.1 |

The three of a row ran at the same time, once each; two more such rows of
clang gave 13% and 16% less with LTO, and 25% and 28% less with PGO. PGO
counted another, smaller compile, of `fjs/types/btree/set`. Every output
is Node's. `-O3 -march=native`, a constant address of the memory and huge
pages gained nothing. A build of the whole compiler with clang and LTO
takes about 105 s on 4 cores.

The C says what a C compiler can not see by itself (2026-12-23), since the
runtime and its callers stand in different units and each constant was a
static that `fjs_init` sets:

- **A constant or a string literal whose value is known** before the
  program runs is a `static const` in the shared header:
  [`fjs/ir/c/known`](../../../fjs/ir/c/known/module.f.js). Such are 1,803
  of the compiler's; the `drop` of a number constant then folds away.
- **`__attribute__((const))` or `((pure))`** stands on the prototype of a
  function that only computes, or only reads:
  [`fjs/ir/c/effects`](../../../fjs/ir/c/effects/module.f.js). A function
  with a loop or a recursion gets none, since C may drop a call of a marked
  one, and the function might not end.
- **A test of a tag above bit 31**, `(x & mask) == tag`, tests the field
  shifted down, so that clang makes one range test of a chain of tags.

The compile of `fjs/types/list` takes 26.88 G instructions in place of
28.35 G, and the compiler has 18.8 MB of code in place of 22.0 MB. The
compile of `fjs/stable.f.js` by the compiler built with clang and LTO, the
four builds side by side, twice, every output Node's, in seconds:

| Build | first | second |
| --- | ---: | ---: |
| neither | 817 | 807 |
| PGO | 891 | 861 |
| hints | 729 | 721 |
| hints and PGO | 713 | 673 |

PGO stays an option. It gains only with these hints, and depends much on
what it counts: train it on a large compile, such as
`--pgo '["compile","fjs/compiler/tokenizer/module.f.js","/tmp/o.js"]'`, not
on a small one. clang needs its profile runtime (`libclang-rt-18-dev` on
Ubuntu). Two hints of a probe are left out: `cold` on the heap's slow paths
gained 0.8%, and needs a mark in the IR; an `extern const` view of what the
owner's unit writes gained 1.2%, and is not standard C.

After M3, the driver itself moves to FJS, so that a compiler built through C
can build a program with no Node. [`fjs/ir/build`](../../../fjs/ir/build/module.f.js)
is that command (decided by the owner 2026-12-22: a program of its own, not
part of `fjs/stable.f.js`; `make` runs the C compiler; C before WASM). It
holds L1 and the C host's files as generated data, so the directory that it
writes builds with no file of the repository:

```sh
node fjs/ir/build/main.mjs build app.f.js out
make -C out CC=clang
```

[`compiler.mjs`](../../../fjs/ir/build/compiler.mjs) builds the command itself
as a native program, `out/program`, with PGO, which it trains on the build of
the C host's CLI program; `--no-pgo` leaves that out:

```sh
node fjs/ir/build/compiler.mjs out
```

That build is small, yet goes through every stage of the command. The command
built so builds itself in 322 s, and without PGO in 348 s (clang 18, one core
each, side by side, once; 2026-12-27).

Its C is that of `compiler-wasm.mjs --target c`, byte for byte, on four
programs: a one-line one, a small CLI (`--cli`), and the tokenizer with one
round and with two. The one-line program takes 3.8 s in place of 8.1 s, since
L1 is no longer parsed. The C host gained `rm`, which `writeFiles` performs
where a write fails. Built through C, the
command built itself again with no Node, to the same 70 files (2026-12-23,
62 minutes, about 1.06 GB).

`test` and `run` are `fjs t` and `fjs r` through the same path. A native
program loads no module that was not compiled into it, so each command
([`fjs/ir/build/run`](../../../fjs/ir/build/run/module.f.js)) writes a module
that imports the proofs under the working directory, or the program to run,
builds it as `build` does, compiles the C by `make` without LTO, by clang at
`-O2` where there is one and else by `cc` at `-O1`, and runs it. For that the C host performs `sandbox` and `catch`, `spawn` and
`childWait`, and `availableParallelism`. A throw that `sandbox` or `catch`
takes recovers the Heap to its top, which frees what no root holds, so the
functions of the host that wait below it list what they own, and
`fjs_thrown` holds that through the recover (`fjs_owned`, `host.h`). What is
not as on Node: a module that throws as it is loaded ends the run, where
Node reports one failed proof, and one that ends in a `throw` stops the
command before the build; a module that exports no proof is not loaded, so a
throw in the values of its constants does not show; a trap that is no throw, such as a stack
overflow, ends it too; and a module that the compiler refuses stops the
command.

`--target wasm` writes a WebAssembly module in place of the directory: the
bytes that `compiler-wasm.mjs --out` writes. The emitter gives each function
to the binary writer as soon as it is emitted, and the writer keeps it as bit
vectors, a byte a byte, so that the build holds the instructions of one
function at a time and no array of numbers as long as the file. With
no Node, the command built through C wrote its own WebAssembly module, 37 MB,
in 102 minutes and 1.8 GB, 16 minutes of them in the emitter, to Node's
bytes (2026-12-23; with C units compiled without LTO or PGO).

The build works on several processors at once. Two operations of
[`fjs/effects/node`](../../../fjs/effects/node/module.f.js) say what may be
done in any order: `parallel(f, n)` gives what a pure `f` answers to each
number below `n`, and `reach(f, roots, n)` the same for tasks that lead to
one another. Every host has both; a JavaScript one computes one task after
another, and the C host shares them among copies of its process
([`copies.h`](../../../fjs/ir/c/host/copies.h)). A copy is a `fork`: it
sees the whole heap with nothing copied and no atomic count, and hands back
only the blocks that its answers name, which the process places in its own
heap. A copy that fails or that the system ends loses nothing, since its
tasks are computed again, so the output is the same whatever happens to the
copies. `FJS_JOBS` is how many processes work at once; unset, it is the
count of processors, 8 at most.

The files are parsed and linked at the same time
([`together`](../../../fjs/compiler/edag/together/module.f.js)); each
function that no other holds becomes normalized FAST alone; the functions
are lowered as tasks that lead to one another, from the exports on; and
each stage after that gives its work in parts as data
([`fjs/ir/split`](../../../fjs/ir/split/module.f.js)), which a caller with
no such host computes in turn. The command, built through C (clang 18, LTO
and PGO), builds itself in 63 to 70 s on 4 processors and in 114 s on 1
(2026-12-30). The output is the same byte for byte. What is still done in
turn: the choice of how the program's objects are kept (D1), the constants
of the module, and what gathers the answers.

The earlier rough estimate was 2–3 weeks to M3. c1–c4 are about a week of
emitter and host work. c5–c7 depend on lowering time: building the
compiler takes about 1.5 hours of lowering on Node per attempt (the
reference self-compile, 2026-12-19), so each fix found at M3 costs at
least that much, and M3 is the riskiest part of the estimate.

## Risks

- **Lowering time, not C, dominates M3.** Each stage-1 build lowers the
  whole compiler first. The C build itself takes 73 s on 4 cores (c6).
- **Undefined behavior slips in.** Every arithmetic rule above avoids UB
  by construction, and debug run proofs add `-fsanitize=undefined` to
  catch what the rules miss.
- **Bit-exact floats.** The IR reaches floats only through operations
  that WASM has, and those (`sqrt`, `floor`, `ceil`, `trunc`, `nearest`,
  the four arithmetic ones) are exactly rounded in C too, given
  `-ffp-contract=off`. A C library call with its own rounding, such as
  `pow`, must stay out of the emitter.
- **Stack depth** in the compiler under C differs from V8; c5 makes the
  stack size an option and c7 records what the compile needs.
