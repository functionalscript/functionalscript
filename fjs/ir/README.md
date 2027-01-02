# Code IR

The typed, low-level IR between normalized FAST and the backends. A module
of it is plain data from end to end: a producer writes it, the checker
types it, passes rewrite it, and an emitter writes its target from the
typed form, with no text between the stages. It has two producers, the
[lowering from FunctionalScript](./from_fast/README.md) and people, who
write modules by hand with [constructors](./module.f.js), and two
emitters, [WASM](./wasm/module.f.js) and [C](./c/module.f.js). The
FunctionalScript runtime itself, values, strings, bigints, containers,
functions and the heap, is [written in the IR](#the-runtime).

This file says how the IR works today, and each section links the module
that holds the details. For the rest:

- [How to read Code IR](./guide/README.md) is a tour in chapters, for a
  first reading.
- [From normalized FAST](./from_fast/README.md) says what the lowering
  takes, what it writes and what it refuses.
- [The index of design notes](../../doc/sasha-gil/ir/README.md) says which
  notes are decided, and holds the current priorities.
- [`todo`](./todo/) holds the open tasks, and
  [`todo/slices.md`](./todo/slices.md) the history: the steps in which the
  IR was built and the decisions behind them.

## The pipeline

```text
FunctionalScript text
  │  the compiler, then edag/to_fast
normalized FAST
  │  from_fast: lower, then link L1 and the runtime, and inline
plain stage ◄──── a module written by hand
  │  lifetime: writes each dup and drop
owned stage
  │  check: types, ownership, which functions may fail
checked module
  │  assume: a release build only
  ├── wasm: emit ── a WebAssembly module, run by host/js
  └── c: emit ───── C files, built with c/host
```

A module in the **plain stage** reads a counted value as often as it needs
to. In the **owned stage** each owned value is consumed exactly once on
every path. `check` takes the owned stage; `checkPlain`, which the lifetime
pass starts from, takes the plain one. A module with no counted value is
the same in both.

[`pipeline`](./pipeline/module.f.js) holds the chain from the plain stage to
what an emitter reads, for a named profile: `cRelease`, `cChecked`,
`wasmRelease` or `wasmChecked`. Every caller takes it from there. Why it is
so is in [pass-pipeline.md](../../doc/sasha-gil/ir/pass-pipeline.md).

A function on floats needs no runtime:

```js
import { unwrap } from '../types/result/module.f.js'
import { write } from '../media/wasm/binary/write/module.f.js'
import { f64, fn, if_, lt } from './module.f.js'
import { readyOf, wasmRelease } from './pipeline/module.f.js'
import { emit } from './wasm/module.f.js'

const max = fn([['a', f64], ['b', f64]], f64, (a, b) => if_(lt(a, b), b, a))
const ready = unwrap(readyOf(wasmRelease)({ imports: [], functions: [['max', max]], exports: ['max'] }))
const bytes = write(emit(ready))
```

A program goes through all of it. Here `fast` and `imports` are a module's
normalized FAST, the module exports `greet`, and `runtime` holds L1,
lowered once, as `compiler-wasm.mjs` makes it:

```js
const program = unwrap(lower({}, runtime)(fast, imports))
const bytes = write(emit(unwrap(readyOf(wasmRelease)(program))))

const { exports, host } = loadProgram(contractFactory())(new WebAssembly.Module(Uint8Array.from(bytes)))
const input = host.own('Sasha')
const answer = exports.greet(input)
host.take(answer) // the answer as a JavaScript value
host.drop(answer)
host.drop(input)
```

## Map of this directory

|Module                                    |Holds                                                                  |
|------------------------------------------|-----------------------------------------------------------------------|
|[`types.ts`](./types.ts)                  |the data: types, terms, functions, modules, and the checker's answer   |
|[`.`](./module.f.js)                     |the constructors, and the facts about types that the stages share      |
|[`view`](./view/module.f.js)              |what a module says of its types, functions and constants, by name      |
|[`facts`](./facts/module.f.js)            |what the terms of a body do, by one walk that the later stages read    |
|[`check`](./check/module.f.js)           |the checker: a type for every term, or the module refused with a reason|
|[`check/owned`](./check/owned/module.f.js)|the owned-stage check: each owned value consumed once on every path    |
|[`check/binding`](./check/binding/module.f.js)|the agreement of a module's imports with what binds them             |
|[`check/hints`](./check/hints/module.f.js)|the rules of the inline hints                                          |
|[`check/bodies`](./check/bodies/module.f.js)|the rules of whole bodies: what may fail, the hooks, the made codes   |
|[`check/typing`](./check/typing/module.f.js)|what a check typed, for the next one, which types only what a pass wrote|
|[`lifetime`](./lifetime/module.f.js)      |the lifetime pass: a module's plain stage to its owned stage           |
|[`split`](./split/module.f.js)           |work in parts as data, one part of a run of functions, for a host that does several at once|
|[`print`](./print/module.f.js)           |the IR as text, for review and golden proofs                           |
|[`records`](./records/module.f.js)       |the records pass: an object only read back by its keys, split in locals|
|[`inline`](./inline/module.f.js)         |the inline pass: a function's body at each call that its hint asks for |
|[`assume`](./assume/module.f.js)         |the assume pass: a release build without the tests of `assumed` traps  |
|[`names`](./names/module.f.js)           |sets of names for the passes of ownership, the lifetime pass and the owned-stage check|
|[`pipeline`](./pipeline/module.f.js)     |the pass pipeline: the one chain of stages from a module to an emitter, and what every emitter prepares alike ([`literals`](./pipeline/literals/module.f.js): the string literals and their data segment; [`codes`](./pipeline/codes/module.f.js): the table of codes), and the [budget rounds](./pipeline/rounds/module.f.js) of a build |
|[`wasm`](./wasm/module.f.js)             |the emitter, to the AST of [`fjs/media/wasm`](../media/wasm/README.md) |
|[`c`](./c/module.f.js)                   |the C emitter, to the text of one translation unit or of several that compile at once (slices c1 to c3 and c6: every construct of the checked IR, the memory with guard pages, traps to the host), and its C host in [`c/host`](./c/host/host.h) (c4), with the effect runner of a CLI program, [`effects.h`](./c/host/effects.h), which shares pure work among [copies](./c/host/copies.h) of the process, and its `main` (c5), and [`build.mjs`](./c/host/build.mjs), which builds a program of several units (c6), and [`image.h`](./c/host/image.h), which keeps the constants of a program in its own file on Linux, made once by its build, so that a start reads them; [`c/known`](./c/known/module.f.js) and [`c/effects`](./c/effects/module.f.js) find what it tells the C compiler: constants whose value is known, and functions that only compute or only read|
|[`build`](./build/module.f.js)           |the `build` command: a program and its imports to a directory of C with the C host and a `Makefile`, or with `--target wasm` to a WebAssembly module, by effects alone; `node fjs/ir/build/main.mjs build app.f.js out`, then `make -C out`; [`compiler.mjs`](./build/compiler.mjs) builds the command itself as a native program, with PGO|
|[`build/run`](./build/run/module.f.js)   |the `test` and `run` commands, `fjs t` and `fjs r` with no JavaScript engine: each writes a module that imports the proofs under the working directory, or the program to run, builds it to C in `.fjs-ir`, compiles that by `make` and runs it; what the compiler refuses in one of the modules stops the command|
|[`from_fast`](./from_fast/README.md)      |the lowering from normalized FAST, with the types from a table; its [linking chain](./from_fast/link/chain/module.f.js) names the steps that make a whole program of what it made |
|[`l0`](./l0/module.f.js)                 |the interfaces of L0 as data, and `any`, the type that they seal       |
|[`l0/host`](./l0/host/module.f.js)        |the `fjs:l0` imports as the L0 view's functions, over handles          |
|[`host/js`](./host/js/module.mjs)|the JavaScript host: a program's `fjs:host` imports; [`host/js/test`](./host/js/test/module.mjs) adds the L0 view rows that a module that is not a program still takes|
|[`benchmark`](./benchmark/proof.mjs)     |the benchmark's programs, and the budget of imports that each still calls on the JavaScript host|
|[`native`](./native/module.f.js)         |the interface of L1's native rows as data, `Native`                    |
|[`runtime/box`](./runtime/box/module.f.js)|the NaN box's constants, one copy for the runtime's modules           |
|[`runtime/any`](./runtime/any/module.f.js)|Any written in the IR over the NaN box                                |
|[`runtime/string`](./runtime/string/module.f.js)|short strings in the box and long strings in the IR heap        |
|[`runtime/bigint`](./runtime/bigint/module.f.js)|bigints: the short box and the long block                       |
|[`runtime/containers`](./runtime/containers/module.f.js)|arrays and objects in the IR heap                       |
|[`runtime/functions`](./runtime/functions/module.f.js)|function values in the IR heap                            |
|[`runtime/number`](./runtime/number/module.f.js)|the number rows of L1's native interface, written in the IR     |
|[`runtime/heap`](./runtime/heap/module.f.js)|the Heap written in the IR: the bump arena and the paged size classes|
|[`guide`](./guide/README.md)             |how to read Code IR: a tour of the pipeline                            |
|[`todo`](./todo/)                        |the open tasks of this directory                                       |
|`bridge-b1`, `ownership-b1`, `packed-v1`, `encoded-v2`, `providers-v3`|experiments on representation and composition, which no other module imports; their notes are in [the index](../../doc/sasha-gil/ir/README.md#research-and-experiment-notes)|
|[`boundaries`](./boundaries/module.f.js)|which aspect each folder is of, and the imports that cross a boundary|

## The language

[`types.ts`](./types.ts) defines the data, and
[`module.f.js`](./module.f.js) the constructors. Types and terms are
tuples with a tag first. [`print`](./print/module.f.js) writes a module as
text, for review and proofs; nothing reads that text back.

### Modules

A module holds the interfaces that it imports, its constants, its
functions, and the names of the functions that it exports.

- **An interface** is data: the sealed types that it names, its constants,
  and the signatures of its functions. Its `abi` names the imports that
  bind it on a host. One that says `instructions`, as L0's `Memory` does,
  is bound by the target's own instructions instead.
- **A constant** is evaluated once, by `init`, which a module with
  constants exports and the host calls before anything else. Constants are
  evaluated in their order, and each reads only those before it, itself or
  through the functions that it calls. A `guarded` one may be read earlier,
  and then the read traps, as JavaScript's temporal dead zone throws.
- **A module may define sealed types** (`defines`), as the runtime's Any
  defines `any`. Only that module sees the bits that carry their values.

### Types

|Type                    |Holds                                                                                   |
|------------------------|----------------------------------------------------------------------------------------|
|`int(lo, hi)`           |the integers from `lo` to `hi`, a range that fits one word of 64 bits; `u(n)` and `i(n)` are the usual ones|
|`f64`, `f64c`           |an IEEE double, and one whose only NaN is `0x7FF8_0000_0000_0000`                       |
|`bool`, `never`         |the sum of `false` and `true`, and the sum with no variant, the type of a term that gives no value|
|`product(fields)`       |a record of fields in their order; `unit` has none                                      |
|`sealed(module, name)`  |a type that an interface names and does not show, as `any`; `only(any, 'number')` is the values of some of its variants|
|`code(params, result)`  |a pointer to a top-level function of the module                                         |
|`codeUnit`, `unit7`, `id6`|closed brands over `u(16)`, `u(7)` and `u(6)`: small integers that are known to come from a string's units|

**Subtyping is the subset relation.** A narrower range is a subtype of a
wider one, `f64c` of `f64`, `never` of every type, fewer variants of more,
and a product of another with the same fields in the same order, each a
subtype.

**A product stays in its function.** A local, a loop's parameter and the
value of a branch may be one, but no signature names one, except `unit` as
a result.

### Terms

|Term                                     |Is                                                                    |
|-----------------------------------------|----------------------------------------------------------------------|
|`lit`, `get`, `let_`, `constant`         |a literal, a local, a binding, and a constant of the module or of an interface|
|`make`, `field`, a variant               |a product, a field of one, and a `bool`                               |
|`match`                                  |the one branch: on a `bool`, or on the variants of a sealed type; `if_`, `not` and `cast` are written with it|
|`block`, `loop`, `br`                    |a region that a `br` to its label leaves, one that a `br` repeats with the next values of its parameters, and the one transfer; `return_` is a `br` out of the function|
|`call`, `codeOf`, `call_ref`             |a call of a function of the module (`self`) or of an interface, a function as a value, and a call of such a value|
|`trap`, `misuse`, `assumed`              |[a failure at a named point](#failure)                                |
|an operator                              |below                                                                 |

|Operators                                |Take                                                                  |
|-----------------------------------------|----------------------------------------------------------------------|
|`add`, `sub`, `mul`                      |two integers, or two floats                                           |
|`div`                                    |two floats, or two unsigned integers whose divisor's range leaves out 0|
|`rem`                                    |two unsigned integers, as `div` does                                  |
|`eq`, `lt`, `le`                         |two integers or two floats                                            |
|`neg`, `abs`, `sqrt`                     |a float                                                               |
|`and`, `or`, `xor`, `shl`, `shr`         |two unsigned integers, a shift's count below 64                       |
|`float`, `trunc_sat`                     |an integer within ±2^53, to the float of its value; a float, to a range, truncated and saturated|
|`canon`, `to_bits`, `from_bits`          |a float, to an `f64c`; an `f64c`, to its 64 bits; an unsigned integer, to the float of those bits|
|`seal`, `unseal`, `release`              |[the bits of a sealed type](#types-that-a-module-defines), where the module defines it|
|`code_bits`, `code_at`                   |a code value to its index in the table and back, in a module that defines a sealed type|
|`code_unit_of`, `unit7_of`, `id6_of`, `as`|a small integer into a brand, and a brand back to its integer        |

**Integer arithmetic is exact.** The type of a result is the range that
interval arithmetic gives, so nothing wraps, and a result whose range needs
more than 64 bits is refused.

## What the checker establishes

[`check`](./check/module.f.js) answers the module with a type beside each
term, or refuses it with the function's name and the reason
([DESIGN.md §10](../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)).
The emitters read only what it answers.

### Flow refinement

In each arm of a `match` on `lt`, `le` or `eq` of two integers, or on a
`not` of one, an operand that is a local has the range that the comparison
leaves it: after `lt(i, n(10n))`, an `i: u(8)` is `int(0, 9)` in the true
arm. This is how a sum of two `u(32)` becomes a `u(32)` again behind a
check. The checker keeps one range for each local and nothing that relates
two locals. The rules are in
[comparison-refinement.md](../../doc/sasha-gil/ir/comparison-refinement.md),
and their executable model is
[`check/refinement`](./check/refinement/module.f.js).

### Ownership

A value of a sealed type whose interface names a `dup` and a `drop` is
**counted**: a call answers an owned one, a parameter borrows unless it is
written `own(name, type)`, and constants and string literals are borrowed.
A sealed type that names neither is **linear**, as Containers' `builder`
is: each path consumes a value of it once, and nothing copies it. Variants
that the interface names as `copy`, as `undefined`, `null` and `boolean` of
`any` are, need no counting.

[`check/owned`](./check/owned/module.f.js) checks that each owned value is
consumed once on every path and that no borrow outlives what it leans on.
The [lifetime pass](./lifetime/module.f.js) writes the owned stage: a local
moves at its last use, an earlier use that takes it over is a `dup`, and
what a scope still owns is dropped where it ends. The checker then checks
what the pass wrote, so a mistake of the pass is a refusal, not a leak.

A function marked `lends` answers a borrow of its borrowed arguments, as a
read of an array's item in place does.

### Failure

Whether a call may fail is the IR's one effect. A function of an interface
declares it (`mayFail`), and the checker infers it for each function of the
module. There are three kinds of `trap`, which differ in who is at fault:

|Term              |Stands where                                          |Counts as failing|In a release build           |
|------------------|------------------------------------------------------|-----------------|-----------------------------|
|`trap(reason)`    |the program fails, as L0 does past an array's end     |yes              |stays                        |
|`misuse(reason)`  |only a bug of the caller leads, or memory is out      |no               |stays                        |
|`assumed(reason)` |only a broken invariant of the module's own data leads|no               |`assume` takes the test away |

A throw is a call of L0's `Functions.throw`, which takes over the value and
answers `never`. The function that throws drops what it owns first. What
its callers hold is abandoned, as after a trap, and the
[heap recovers it](#the-runtime).

### Types that a module defines

These forms are for the runtime's modules. A program sees `any` only
through Any's functions.

- `unseal(v)` gives the bits that carry a value and `seal(t, b)` makes a
  value of bits. Both are no instruction at all.
- The `dup` and `drop` of a counted type work on bits, and only the
  lifetime pass writes calls of them
  ([defined-hooks.md](../../doc/sasha-gil/ir/defined-hooks.md)).
- Bits carry no ownership, so the checker takes a `seal` of a counted type
  only in the forms that it can follow: a new owner, whose bits a function
  marked `counts: 'new'` answers, as the Heap's `alloc` does; a pack that
  holds no address, a short string or a short bigint built of branded
  units or a range
  ([addressless.md](../../doc/sasha-gil/ir/addressless.md)); copy variants;
  and the forms of a slot function.
- A **slot function** (`slot`) moves an owner into a word of memory, or
  loads, lends or drops the one that is there. Each array and object of the
  runtime is built on these.

What the checker cannot see is trusted: that a hook tells a reference from
other bits, and that a module keeps each slot's owner once. The proofs on a
host, which count what is left alive, are the evidence for that.

Every point that is taken on trust, here and in the passes, the emitters and
the hosts, is listed in
[trusted.md](../../doc/sasha-gil/ir/trusted.md); a change that adds one adds
a row there.

## The passes

|Pass                              |When                              |Does                                                    |
|----------------------------------|----------------------------------|--------------------------------------------------------|
|[`records`](./records/module.f.js)|in linking, after L1              |splits an object that is only read back by its keys into locals|
|[`inline`](./inline/module.f.js)  |last in linking                   |copies the body of each function hinted `inline: 'always'` into its calls|
|[`lifetime`](./lifetime/module.f.js)|on the plain stage              |writes the owned stage                                  |
|[`assume`](./assume/module.f.js)  |on the checked module             |removes the tests that lead only to an `assumed` trap   |

A checked build leaves `assume` out. `inline` also exports `inlineHooks`,
which the WASM emitter runs to copy a hinted `dup` or `drop` into the calls
that the lifetime pass wrote.

## How a program is made

[`lower`](./from_fast/module.f.js) takes a module's normalized FAST and
answers one IR module. What it does depends on what it is given.

- **With a table of signatures** it lowers the exported functions that the
  table names, at the types that it gives them. L1 itself, the
  FunctionalScript bodies of JavaScript's operators, is lowered this way.
- **With a runtime that holds L1** the module is a **program**: an export
  that no table types takes and answers `any`, and its operators, member
  reads and calls become calls of L1 where no faster path is known.
  An export `k` that is a value, not a function literal, is a constant that
  `init` makes, and the host reads it by
  [`value.k`](./from_fast/README.md#exports-that-are-values), a function of
  no parameters: the program has no export `k` then.

A function that the module does not export is inlined at its calls, unless
it calls itself or, in a program, passes the size that
`runtime.inlineLimit` sets, if it is given. A function used as a value is
lifted to a function of its own, with a frame of what it captures. An
analysis named
[D1](./from_fast/d1/bodies/module.f.js) decides which object literals of a program
may stay products and which must be objects.

A program is then linked, by
[`from_fast/link`](./from_fast/link/module.f.js), in this order:

1. L1's bodies that the program reaches are merged in, as `l1.add`.
2. `records` splits objects, [`literals`](./from_fast/literals/module.f.js)
   makes each boxed number once, and
   [`whole`](./from_fast/whole/module.f.js) builds small arrays and objects
   in one call.
3. Each constant that may hold a heap block is rooted, so that it outlives
   a recovery.
4. Any, String and the Heap are merged in, as `any.*`, `string.*` and
   `heap.*`. [`composition`](./from_fast/composition/module.f.js) picks
   their variants.
5. Each entry that a host calls is bracketed with the Heap's `enter` and
   `leave`; its body moves to `bracket.body.*`.
6. Constants that `init` may read too early are guarded, `inline` runs, and
   the imports take the names of the host's contract, `fjs:host`.

So a program is one module, whose runtime is inside it.

## The runtime

[L0](./l0/module.f.js) is the set of interfaces that programs and L1 are
written against: `Any`, `String`, `BigInt`, `Containers` and `Functions`.
Beside them are the low-level `Memory`, whose calls are the target's loads
and stores, and `Ref`, which counts what the host holds.
[`Native`](./native/module.f.js) is the interface of the operations that L1
has no FunctionalScript body for. Linking binds all of these to the modules
under [`runtime`](./runtime/), but for what only a host has.

**A value of `any` is 64 bits, a NaN box**
([`runtime/box`](./runtime/box/module.f.js)). A number, `undefined`,
`null`, a boolean, a short string and a short bigint are their bits and
need no memory. Anything else is a reference to a counted block of the
heap, or to a function of the host's:

|Kind         |Short form, in the box                 |Block of the heap                              |
|-------------|---------------------------------------|-----------------------------------------------|
|string       |up to 8 units, by the tags of [`short.f.js`](./runtime/string/short.f.js); the runtime's own results are short up to 2|a length, then UTF-16 units; a long literal is a static block of the data segment|
|bigint       |a magnitude below 2^51                 |a sign and 32-bit limbs                        |
|array, object|none                                   |a length and a capacity, then a box for each item, or for each key and value|
|function     |none                                   |its code's index, its `length`, then its captures|

**The heap has two families, each with a checked variant**
([`runtime/heap`](./runtime/heap/module.f.js)). A program links the paged
one, which counts in a header before each block and reuses freed blocks by
size class. `debug` in the lowering's `runtime` picks the variants of Any
and the Heap that check each reference, and `paged: false` picks a bump
arena, which in release neither counts nor frees.

**What a throw or a trap abandons is freed by a recount.** Once no call is
left, the paged heap finds what is alive from its roots, the constants and
what the host holds, and frees the rest
([h4.md](../../doc/sasha-gil/ir/h4.md)).

## The targets

Both emitters read a checked module and give the same answers, which their
[proofs](#proofs) compare.

|The IR                |WASM                                                      |C                                                        |
|----------------------|----------------------------------------------------------|---------------------------------------------------------|
|a range               |an `i32` where it fits 32 bits, else an `i64`             |a 32-bit or 64-bit integer, by its sign                  |
|a float, a `bool`     |an `f64`, an `i32`                                        |a `double`, a `uint32_t`                                 |
|`any`                 |an `i64`                                                  |a `uint64_t`                                             |
|a product             |a value for each field                                    |a local for each field                                   |
|a trap                |`unreachable`                                             |a jump to the host's catch point, with the reason        |
|a constant            |a global, which `init` sets                               |a static, which `fjs_init` sets                          |
|a string literal      |a global: its bits, or the address of a block of the data segment|a static, set by `fjs_start` the same way         |
|a code value          |an index in the table that the loader makes               |an index in a static table                               |
|`Memory`              |instructions on the memory that the loader makes          |4 GiB of reserved addresses with a guard page            |

- **WASM** needs WebAssembly 2.0. The module says what it needs of the
  loader in the custom section [`fjs.layout`](./wasm/layout/module.f.js). A
  release build traps with no reason. With `emit`'s `reasons` each trap
  first stores the code of its site, and
  [`fjs.traps`](./wasm/traps/module.f.js) says what the codes mean.
- **C** is one file (`emit`) or several that compile at once (`emitUnits`),
  with a header for the host (`header`). An export `max` is `fjs_max`. A
  debug build checks each address of the memory.
  [c-backend.md](../../doc/sasha-gil/ir/c-backend.md) holds the decisions
  and the measurements.

## The hosts

What a host and a program promise each other is
[host-contract.md](../../doc/sasha-gil/ir/host-contract.md): at most eleven
imports, and `kind_ref` in a checked build, the exports that a host may
call, and the rules of ownership, throws and recovery. In short, a value
that the host passes in is copied into the program's heap, except a
function, which stays the host's. An answer is the host's until it drops
it, and the host reads it in place through functions that the program
exports (`any.*`, `heap.*`).

- **The JavaScript host** is [`host/js`](./host/js/module.mjs), and
  [`l0/host/load.mjs`](./l0/host/load.mjs) loads modules on it:
  `loadProgram` for a program. A module that is not linked imports L0
  itself, as `fjs:l0`, which only the
  [test host](./host/js/test/module.mjs) gives. Both count the values that
  they hold, so the proofs see a leak.
- **The C host** is [`c/host`](./c/host/host.h). With
  [`effects.h`](./c/host/effects.h) it runs a command-line program and
  performs its effects without Node. It hands a program no functions of its
  own, and it performs the commands that the compiler needs, not all of
  Node's.

A command-line program goes from its source to a native binary in two
commands, from the root of the repository:

```sh
node fjs/ir/build/main.mjs build fjs/ir/c/host/cli.f.js DIR
make -C DIR
```

The first writes the C of the program, the C host and a `Makefile`, and the
second makes `DIR/program`. With `--target wasm` the first writes a
WebAssembly module in place of the directory.

No part of this uses Rust. NaNVM, the Rust VM of this repository, was the
runtime of programs until December 2026 and is a separate implementation
now; older notes and some comments still name its `.wasm`.

## Limits

Everything that the IR does not take is refused, never answered with a
wrong module. Limits that surprise:

- A signature names no product, but for `unit` as a result, and the only
  sums are `bool` and `never`.
- A loop's parameter may not be a product that holds a counted value.
- An integer has one word at most, `div` and `rem` of integers take
  unsigned ones, and an operator never mixes integers and floats.
- An arm of a `match` on a `bool` names no operand.
- A `br` to a loop gives every parameter, in their order.
- No function is named `init` or `trap_reason`. The C emitter also refuses
  an export named `start`.

What the lowering refuses of FunctionalScript is in
[its README](./from_fast/README.md#what-it-refuses), and the inventory with
its order of work is
[refusals.md](../../doc/sasha-gil/ir/refusals.md).

## Proofs

- **Each module's `proof.f.js`** pins what the module writes and what it
  refuses, over the hand-written modules of
  [`testlib.f.js`](./testlib.f.js).
- **[`wasm/proof.mjs`](./wasm/proof.mjs)** runs those modules on the host's
  engine and compares each exported function with a JavaScript twin: the
  same value, a throw of the same value, or a trap. After each call the
  host's count of values must be what it was.
- **[`from_fast/proof.mjs`](./from_fast/proof.mjs)** does the same for
  FunctionalScript, whose twins are the original functions, and
  [`from_fast/random`](./from_fast/random/README.md) for programs that it
  generates from a seed.
- **[`c/proof.mjs`](./c/proof.mjs)** and
  **[`c/host/proof.mjs`](./c/host/proof.mjs)** build the C with clang and
  gcc, where the machine has them, and compare it with the WASM and with
  JavaScript.
- **[`benchmark/proof.mjs`](./benchmark/proof.mjs)** pins which imports
  each benchmark program calls.
