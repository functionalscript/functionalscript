# A second backend for Code IR

Investigation (2026-12-20, nothing decided). WASM is the first backend of
Code IR. This note asks what the second one should be: LLVM IR, or the
source of a programming language such as C, Rust, Zig or Go, and gives a
recommendation and questions for Sergey.

Facts about our IR come from main at `23ef23e`. Facts about other tools
come from the pages under [Sources](#sources); a statement marked "from
memory" was not checked against a source this time.

## Summary

- **Recommended: C as the target language** (C11, with the clang and gcc
  extensions behind a feature switch), emitted as text by FJS itself.
  LLVM IR is a possible later backend, for the few things that C cannot
  spell.
- **The serious alternative is Rust from the IR's low level**, which
  [type-system.md](./type-system.md#emitting-wasm-and-rust-from-the-same-module)
  already plans as the second emitter, with the heap as one safe buffer
  ([pointer-width.md](./pointer-width.md#decision)). If the second backend
  must replace today's FAST-to-Rust path soon, Rust wins: see
  [question Q1](#questions-for-sergey).
- **Measured (2026-12-20): native code is worth about 2.5×.** Today's
  benchmark `.wasm`, turned into C by `wasm2c` and built with clang `-O2`,
  runs 1.7–4× faster than V8, but plain JavaScript is still faster on 6 of
  9 programs: the runtime, not the engine, takes most of the time
  ([measurement](#measurement-wasm2c-and-clang-2026-12-20)).

## What the second backend has to spell

The checked low level of Code IR, the last stage before an emitter, holds
only these things ([types.ts](../../../fjs/ir/types.ts),
[emission guide](../../../fjs/ir/guide/emission.md)):

| IR construct | WASM today | What a second target needs |
| --- | --- | --- |
| integer ranges, one word (up to 64 bits) | `i32` or `i64`, `_s`/`_u` by range | fixed-width integers, unsigned arithmetic |
| integer ranges, two words (to 128 bits, planned in type-system.md) | a wide-integer pass | a 128-bit type, or the same pass |
| `f64`, `f64c`, NaN box as `u64` bits | `f64`, `i64.reinterpret` | a bit cast that keeps NaN payloads |
| products, multi-value results | one local per field | structs or tuples |
| sums | tag and payload, or declared bits | integers and masks (already lowered) |
| `block`/`br`, `loop` with parameters, `match` | `block`, `loop`, `br_table` | labels and jumps, or loops and `switch` |
| `code(…)`, `call_ref` | table index, `call_indirect` | function pointers |
| heap loads and stores | linear memory | one buffer, with offsets as references |
| `trap(reason)`, a throw | `unreachable`, host reads `heap.has_thrown` | unwinding to the host's entry |
| hosted interfaces (10 contract imports) | WASM imports | extern functions |

Three facts narrow the choice:

- **No tail calls are needed.** The WASM emitter does not use
  `return_call`; loops are explicit, and self-calls are ordinary calls.
  So guaranteed tail calls are not a reason to pick or reject a target
  today.
- **The heap and the counts are ours.** Heap, Any, String and the rest
  are IR modules ([runtime-in-ir.md](./runtime-in-ir.md),
  [h4.md](./h4.md)). A target with its own garbage collector or reference
  counting adds a second memory manager that does nothing for us.
- **A throw is a trap that the host survives.** Recovery recounts from
  the roots ([host-contract.md](./host-contract.md), R7), so unwinding
  needs no destructors: the host's entry only needs to regain control.

## Options

### C (recommended)

- **Fits the low level one to one.** Our low level is close to WASM, and
  `wasm2c` and `w2c2` show that WASM maps to C mechanically: locals to
  variables, `block`/`br` to labels and `goto`, `call_indirect` to a
  function pointer table, linear memory to one buffer.
- **Plain text, emitted by FJS.** No foreign function interface and no
  native library at compile time, so the compiler stays pure and can
  still build itself, as it does through WASM today.
- **Optimizer for free.** clang gives LLVM's optimizer, gcc its own, and
  `zig cc` a portable cross compiler. MSVC works for the C11 subset.
- **Integers.** `uint64_t` and friends for one word. `unsigned __int128`
  on gcc and clang for 64-bit targets (from memory: not on MSVC), or C23
  `_BitInt(N)`, which clang and gcc (since GCC 14, from memory) accept
  and which matches our exact ranges; MSVC has no `_BitInt`. Without
  either, the WASM wide-integer pass runs before the C emitter too.
- **Undefined behavior is the cost.** Signed overflow, out-of-bounds
  reads and bad shifts are undefined in C. The checker already proves the
  ranges, so the emitter uses unsigned arithmetic on carriers and never
  relies on signed overflow; `memcpy` does the f64/u64 bit cast. Heap
  offsets are only as safe as the IR's own bounds checks, while WASM adds
  a sandbox and Rust adds a bounds check. A debug build can add both
  back: an emitted buffer check on each load and store, plus
  `-fsanitize=undefined,address`, the way trap reasons are debug-only
  ([trap-text.md](../../../fjs/ir/todo/trap-text.md)).
- **Traps.** A `trap` is a call to a no-return function that records the
  reason and `longjmp`s to the entry; each export wraps its body in
  `setjmp`. That is the WASM model (trap to the host, then recount).
- **Tail calls if ever needed.** clang has `[[clang::musttail]]`; GCC 15
  added a compatible `musttail`, with fixes still landing in 15.x.
- **Compile time.** The compiler's own `.wasm` is 47 MB. C compilers
  handle large generated files better than rustc (from memory), and
  generated functions can be split per file for parallel builds.

### Rust, from the IR's low level

This is not today's [FAST-to-Rust serializer](../../../fjs/rust/serializer/README.md),
which spells FAST against `nanvm-lib`. It is the Rust column of
[type-system.md](./type-system.md#emitting-wasm-and-rust-from-the-same-module):
integers, floats and one `Vec<u64>` heap read by index in safe code.

- **For:** no `unsafe` and no fight with the borrow checker, because the
  heap is a buffer, not references. A bad offset is a panic, never
  undefined behavior. Debug builds check every arithmetic overflow for
  free, which re-checks the range analysis. `u128`/`i128` everywhere.
  The repository already builds Rust in CI, and FJS's MVP already
  targets Rust, so the output links into Rust programs directly.
- **Against:** every heap access pays a bounds check that the IR has
  already proven (the optimizer removes some). No guaranteed tail calls:
  `become` is still unstable, aimed at 2027 at the earliest. A trap is a
  `panic!` caught by `catch_unwind`, which needs `panic = "unwind"`.
  rustc is slower on large generated files (from memory).

### LLVM IR

- **For:** the most control: calling conventions, `musttail`, exact
  `iN` integers, debug info, and no C undefined behavior to avoid, only
  LLVM's `poison`.
- **Against:** the textual format has no stability promise between
  releases (only bitcode is read by later releases), so we would pin an
  LLVM version or write bitcode. Using the C API means a native
  dependency in the compiler. What we would gain over C is narrow and not
  needed soon. Emitting `.ll` text and feeding it to clang is the cheap
  way in, after C.

### Zig

- **For:** a good language for hand-written low-level code, `zig cc` as a
  cross compiler, arbitrary-width integers.
- **Against:** still before 1.0 (0.16.0, April 2026), and each release
  changes the language, so generated code would break with the
  toolchain. Use `zig cc` to build our C instead.

### Go

- **For:** simple, fast to compile, `[]uint64` works as a safe buffer
  the same way as in Rust.
- **Against:** a garbage collector and runtime under a heap that we
  already manage, a weaker optimizer than LLVM or gcc (from memory), no
  128-bit integers, no guaranteed tail calls.

### Cranelift or QBE

- **For:** fast compilation. QBE aims at 70% of an optimizing compiler's
  speed in 10% of the code, for amd64, arm64 and riscv64.
- **Against:** weaker optimization; Cranelift is a Rust library (a
  native dependency) and fits a JIT better; QBE covers three targets.
  Worth a look only if compile time, not run time, becomes the goal.

### No second backend: compile our `.wasm`

`wasm2c`/`w2c2`, or ahead-of-time Wasmtime, already turn our output into
native code. w2c2 reports Coremark about 7% slower than native. This is
the baseline that any second backend must beat; if it is close enough,
the second backend can wait.

## First step: a measurement, not an emitter

1. Run `wasm2c` (or `w2c2`) on the programs of
   [benchmark.md](./benchmark.md), link them with a small C host for the
   10 contract imports, and build with clang `-O2`.
2. Compare with the same programs on V8, and with the Rust and JS
   versions of the perf demos.
3. The gap between that and V8 tells us what native code is worth; the
   gap between that and hand-written C tells us what a real C emitter
   could add (no sandbox checks, real structs, direct calls instead of
   imports for the runtime).

## Measurement: wasm2c and clang, 2026-12-20

The first step above, run on main at `d741ecc`. The untyped benchmark
module of [benchmark.run.mjs](./benchmark.run.mjs) (paged heap, emit A,
116,021 bytes) was loaded on the JavaScript test host with
`loadAdmitting`, as the benchmark does. Its memory, globals and argument
boxes were then saved. `wasm2c` (wabt 1.0.39) turned the same module into
C, 1.38 MB, which clang `-O2` built in 4.5 s. A small C host gives the 9
imports, with the 5 `fn_*` rows aborting, and restores that state. It
checks that the first call answers the same bits as on V8, then times the
same loop, `any.forget(program(...boxes))`, as the JavaScript side.

Times are per call in µs: the median of three rounds, each the median of
10-call batches over 1 s after 20 warm-up calls. The machine is a shared
4-core Xeon at 2.1 GHz and varies by about 30% between rounds, so read
ratios to one digit. "Bounds checks" is clang with wasm2c's explicit
check on each access in place of guard pages.

| Program | JS, Node 26 | IR on V8, Node 26 | IR on Bun 1.4.4 | wasm2c + clang 18 | wasm2c + gcc 13 | clang, bounds checks | V8 / clang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sumTo | 89.7 | 44.8 | 38.4 | 11.8 | 10.8 | 38.0 | 3.8× |
| sumToAny | 88.7 | 221.0 | 160.2 | 91.4 | 120.0 | 188.0 | 2.4× |
| fib | 0.6 | 0.4 | 0.3 | 0.1 | 0.1 | 0.2 | 4.0× |
| readFields | 45.2 | 2,490 | 2,489 | 1,176 | 1,207 | 1,589 | 2.1× |
| callLocal | 4.2 | 128.5 | 122.2 | 45.2 | 61.3 | 137.4 | 2.8× |
| shortOps | 49.8 | 1,662 | 1,296 | 486.3 | 981.6 | 1,420 | 3.4× |
| repeat | 8.5 | 196.5 | 106.1 | 106.6 | 96.7 | 117.3 | 1.8× |
| longArray | 6.4 | 86.6 | 76.2 | 50.6 | 58.8 | 87.2 | 1.7× |
| bigSum | 17.3 | 306.2 | 260.8 | 123.3 | 243.2 | 300.5 | 2.5× |

callMany is left out: its loop calls a host function through `fn_call`,
and the C host has no JavaScript to call. fib is near the timer's
resolution.

- **Native code is worth 1.7–4×, a median of about 2.5×, over V8.** Bun
  is in between.
- **The runtime dominates.** The same programs as plain JavaScript beat
  the native build on 6 of 9, and sumToAny is a tie. readFields is 45 µs
  as JavaScript and 1,176 µs native. Closing that gap is work on the NaN
  box, the heap and property lookups, and it helps every backend.
- **Per-access sandbox checks take most of the gain back.** With wasm2c's
  bounds checks, clang lands near V8. This supports a C backend that
  relies on the IR's own checks (Q2), with buffer checks only in debug
  builds.
- **clang beats gcc** on 6 of 9, by up to 2× (shortOps, bigSum).
- **This is a floor for a C emitter, not a ceiling.** wasm2c keeps WASM's
  shape: one linear memory, globals and calls through an instance struct,
  a `call_indirect` table. An emitter of our own could call the runtime
  directly and keep products in structs.

The scripts, the raw output of each round and a longer report are in the
project's shared files (`second-backend/wasm2c-2026-12-20/`), outside the
repository. On the way, wabt refused the module as emitted: our emitter
writes the `name` section before the data section, which the spec places
after it. The measurement dropped the `name` section. Fixing the order is
a separate task.

## Questions for Sergey

- **Q1. What is the second backend for?** Native speed, portable
  binaries, embedding in Rust programs, or replacing the FAST-to-Rust path
  (the [modular runtime memo](../wasm/modular-runtime.md) says Rust code
  generation moves to the new system once it is mature)? If the last one
  is near, Rust from the low level comes first and C after it.
- **Q2. Is C's undefined behavior acceptable** with range proofs from the
  checker and checks only in debug builds, or must the native output be
  memory-safe like WASM (then Rust, or C with checks always on)?
- **Q3. Which compilers must the output support?** gcc and clang only
  (then `__int128` and `musttail` are available), or MSVC as well (then
  the wide-integer pass runs before C, and no tail calls)?
- **Q4. Should the type-system.md table get a C column** next to Rust,
  or should Rust's column be replaced?
- **Q5. Does the measurement above change the answer?** Native code is
  worth about 2.5× over V8 today, and most of the remaining time is in
  the runtime.

## Sources

- GCC `musttail`: [Bug 83324](https://gcc.gnu.org/bugzilla/show_bug.cgi?id=83324),
  [C++ patch v8, 2024](https://gcc.gnu.org/pipermail/gcc-patches/2024-June/655451.html),
  [Bug 124532](https://gcc.gnu.org/bugzilla/show_bug.cgi?id=124532),
  [clang musttail experience](https://discourse.llvm.org/t/experience-with-clang-musttail/89085?page=2)
- `_BitInt`: [GCC _BitInt patches](https://inbox.sourceware.org/gcc-patches/ZMlxIaAlvN9Unwix@tucnak/T),
  [std-proposals, 2025](https://lists.isocpp.org/std-proposals/2025/08/14798.php),
  [libc++ PR 212435 (MSVC STL)](https://lists.llvm.org/pipermail/libcxx-commits/2026-July/128385.html)
- LLVM IR compatibility: [Developer Policy change, 2016](https://lists.llvm.org/pipermail/llvm-dev/2016-October/105758.html),
  [stability of LLVM IR across releases](https://discourse.llvm.org/t/stability-of-llvm-ir-across-releases/35849)
- Rust tail calls: [project goal 2026](https://rust-lang.github.io/rust-project-goals/2026/tail-call-loop-match.html),
  [Rust should have stable tail calls](https://trifectatech.org/blog/tail-calls-project-goal/),
  [unstable book](https://doc.rust-lang.org/beta/unstable-book/language-features/explicit-tail-calls.html)
- Zig: [Zig 0.16.0 released (LWN)](https://www.linux.org/threads/lwn-net-zig-0-16-0-released.65185/latest)
- WASM to C: [w2c2 issue 1](https://www.github.com/turbolent/w2c2/issues/1),
  [WebAssembly compilation to C, 2026](https://00f.net/2026/07/08/webassembly-compilation-to-c-2026/)
- QBE: [QBE compiler backend](https://c9x.me/compile)
