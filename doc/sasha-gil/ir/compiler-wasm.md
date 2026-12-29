# Stable compiler through IR and WASM

The [CLI adapter](#isolate-the-cli-entry) gets past export selection; lowering then refuses, first a function value and, once #4613 lowers that, the `entry` helper ([Lowering refusals in order](#lowering-refusals-in-order)). The unmodified stable CLI reaches normalized FAST and fails in the IR export selector.
The root exports both a command table and a dispatch result. The selector
requires a function literal or a reference to a known function for each
program export. A one-line array export reproduces the first refusal.
See [the selection rule](../../../fjs/ir/from_fast/module.f.js#L2071).

## Workload and host

The latest whole-compiler Node versus native comparison I found was
[Sergey’s #4537](https://github.com/functionalscript/functionalscript/pull/4537).
The measured revision was [12e3c15a3e972de278a899ecaedfcdd5746e13ea](https://github.com/functionalscript/functionalscript/commit/12e3c15a3e972de278a899ecaedfcdd5746e13ea).
[The later #4539](https://github.com/functionalscript/functionalscript/pull/4539)
measured individual operations. The historical test used Linux x86-64,
Node 26.15.0, rustc 1.100.1 and a matching Cargo release fjsrs built from
`fjs/stable.f.js`. The PR gives no CPU model. It rotated four commands
(two revisions × two modes) through four positions after both builds,
starting a fresh process and including I/O each time.

```sh
node fjs/fjs.mjs c fjs/path/module.f.js comparison.rs
fjsrs c fjs/path/module.f.js comparison.rs
```

Historical medians were 3.98 s (3.35–4.20), 201.1 MiB peak RSS for Node,
and 29.92 s (29.01–30.38), 28.4 MiB for Rust. The 104,478-byte outputs
matched after normalizing generated identifier numbers. These numbers
belong to the historical machine and revision.

This run uses main `e109a5658f2ba6b0fa324bab22afd9379e7e3623`,
Windows 11 Pro, Intel N100 (4 cores, 4 logical processors), 16,515,912 KiB
visible RAM, Node 26.15.0 and rustc 1.100.1 (20ddd0171, x86_64-pc-windows-msvc).
The benchmark uses the default linked program runtime and plain emission.
The [probe](./compiler-wasm.mjs) uses the production resolver, EDAG to FAST,
the same L1 setup as the IR benchmark, lifetime and owned checks, the WASM
writer and the restricted JavaScript program loader. No Rust module or
native fallback participates in this path. Run from a clean checkout of
the benchmark PR using mise. Use a fresh temporary directory for results.

## Reproduce the lowering boundary

```powershell
$dir = Join-Path $env:TEMP 'fjs-e109a565-benchmark'
New-Item -ItemType Directory -Path $dir -Force
$probe = 'doc/sasha-gil/ir/compiler-wasm.mjs'
.\dev.ps1 node $probe
Set-Content "$dir/array.f.js" 'export const commands = [1]'
.\dev.ps1 node $probe "$dir/array.f.js"
Set-Content "$dir/factory.f.js" 'const dispatch = commands => x => commands[Number(x)]; export const main = dispatch([1])'
.\dev.ps1 node $probe "$dir/factory.f.js"
Set-Content "$dir/control.f.js" 'export const main = x => x'
.\dev.ps1 node $probe "$dir/control.f.js" '[42,42]'
Set-Content "$dir/wrapped.f.js" 'const dispatch = commands => x => commands[Number(x)]; const stable = dispatch([1]); export const main = x => stable(x)'
.\dev.ps1 node $probe "$dir/wrapped.f.js" '[0,1]'
```

The full stable graph took 2.695 s for runtime preparation, 96.777 s to
resolve and 85.312 s to normalize (3,680 top-level statements). After
12.4 ms in lowering, exit 1 at **184.797 s**, peak RSS 639,604 KiB.
The exact diagnostic was `commands: an export that is not a function is not in this slice`.
The array reproducer gave the same error in 3.145 s total. The factory
reproducer gave the same diagnostic for main in 3.281 s. That second
example returns a function at runtime, illustrating the static restriction.
There is no full-compiler binary, import list, instantiation, execution
time, linear memory or compiler output to compare for this path.

| Executed control | Through emission | WASM bytes | Module compilation | Load including init | Call and readback | Peak process KiB | Linear bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Identity, 42 → 42 | 6.481 s | 23,776 | 1.02 ms | 5.28 ms | 5.26 ms | 191,900 | 196,608 |
| Wrapped dispatch, 0 → 1 | 5.654 s | 71,660 | 2.52 ms | 7.38 ms | 3.32 ms | 204,036 | 1,245,184 |

Both exited 0. Both imported only `fjs:l0`. Identity imported
`dup_ref`, `drop_ref`, `length`, `call`, `memory`, `table`, `table_base`.
Dispatch additionally imported `text` and `data_base`. Linear sizes are
observed at load and after the call. WASM memory grows monotonically.
Stage timings include logging between marks, argument admission and result
cleanup for calls, and exclude Node startup and static module imports.
These are single-run feasibility controls under load.

## Smaller linked probes

Create these temporary files at the repository root so relative imports
resolve. Execute each with `.\dev.ps1 node $probe <filename>`.

```js
// baseline-entry.f.js
import { main as stable } from './fjs/stable.f.js'
export const main = options => stable(options)
```

```js
// baseline-token.f.js
import { tokenize } from './fjs/compiler/tokenizer/module.f.js'
import { length } from './fjs/types/list/module.f.js'
export const main = input => length(tokenize(input)(''))
```

```js
// baseline-letter.f.js
import { isLatinLetter } from './fjs/text/ascii/module.f.js'
export const main = x => isLatinLetter(x)
```

The tokenizer reached 719 statements and failed lowering after 38.096 s
total, peak 281,172 KiB, with `main: #c62: a function as a value is not in this slice`.
The ASCII probe reached nine statements and failed after 6.020 s,
peak 195,104 KiB, with `#c47: #c75 is read before init evaluates it`.
Both exited 1. Constant numbering is specific to this graph. These are
separate reduction probes, so neither establishes the cause of the other.

The single-export wrapper resolved in 81.979 s (84.408 s cumulative).
I stopped it at 900 s during `toFast`, before the FAST completion mark.
It accumulated 507.55 CPU seconds and peaked at 725,561,344 working set
bytes. This was a wall-time limit under contention. It does not establish
nontermination or memory exhaustion. Remove the three temporary files
before running repository checks.

## Same-revision CLI measurements

Use a separate copy of the native launcher with the stable CLI as its
generated module. The checked-in launcher normally embeds a different
program. Keep this build outside the checkout. From PowerShell 7 run

```powershell
.\dev.ps1 npm ci
New-Item -ItemType Directory -Path "$dir/src" -Force
Copy-Item nanvm/fjsrs/src/main.rs,nanvm/fjsrs/src/lib.rs "$dir/src"
$nan = (Resolve-Path nanvm).Path.Replace('\','/')
(Get-Content -Raw nanvm/fjsrs/Cargo.toml).Replace('../lib',"$nan/lib").Replace('../effects-node',"$nan/effects-node") | Set-Content "$dir/Cargo.toml"
.\dev.ps1 node fjs/fjs.mjs c fjs/stable.f.js "$dir/src/gen.program.rs"
if ($LASTEXITCODE -eq 0) { .\dev.ps1 cargo build --release --manifest-path "$dir/Cargo.toml" }
```

Save this helper as `$dir/measure.ps1`. Run from the checkout root with
no comparison.rs present. Each child gets 180 s. The stopwatch includes
process launch and file I/O. Peak working set is the highest process
high-water mark observed at 20 ms intervals and can miss the last interval.
Hashing and archiving are outside the timed region.

```powershell
param([string]$Executable, [string]$Mode, [int]$Seconds = 180)
$ErrorActionPreference = 'Stop'
$arguments = @('c', 'fjs/path/module.f.js', 'comparison.rs')
if ($Mode -eq 'node') { $arguments = @('fjs/fjs.mjs') + $arguments }
if (Test-Path -LiteralPath comparison.rs) { throw 'Use a checkout without comparison.rs' }
foreach ($round in 1..4) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $child = Start-Process -FilePath $Executable -ArgumentList $arguments -WindowStyle Hidden -PassThru
    $peak = 0
    while (!$child.WaitForExit(20)) {
        $child.Refresh()
        if (!$child.HasExited) { $peak = [Math]::Max([long]$peak, [long]$child.PeakWorkingSet64) }
        if ($clock.Elapsed.TotalSeconds -gt $Seconds) {
            $child.Kill()
            throw "Timeout after $Seconds seconds"
        }
    }
    $clock.Stop()
    if ($child.ExitCode -ne 0) { throw "Exit $($child.ExitCode)" }
    $file = Get-Item -LiteralPath comparison.rs
    Write-Output "$Mode $round $($clock.ElapsedMilliseconds) ms $peak peak working set bytes $($file.Length) output bytes $((Get-FileHash $file.FullName).Hash)"
    Move-Item -LiteralPath $file.FullName -Destination (Join-Path $PSScriptRoot "$Mode-$round.rs")
}
```

```powershell
$nodePath = (.\dev.ps1 node -p 'process.execPath' | Select-Object -Last 1)
& "$dir/measure.ps1" -Executable $nodePath -Mode node
& "$dir/measure.ps1" -Executable "$dir/target/release/fjsrs.exe" -Mode rust
```

The initial Node series ran alongside compiler preparation. Treat these
as loaded observations only. All four processes succeeded with identical
98,790-byte output, SHA-256
`178C9C81EDD70E90CA8B46AC696454AA068679CB55D91249253A9F13C4CC3A14`,
without normalization.

| Node run | Wall ms | Peak working set bytes |
| --- | ---: | ---: |
| 1 | 9,301 | 213,704,704 |
| 2 | 9,050 | 209,780,736 |
| 3 | 7,334 | 210,567,168 |
| 4 | 8,203 | 196,603,904 |

After all other benchmark and check jobs stopped, I repeated the same
helper in a fresh results directory. Median wall time was **10.759 s**.
All four outputs matched the first series byte for byte. The spread and
the slower second series caution against attributing timing differences
to a single cause.

| Node repeat | Wall ms | Peak working set bytes |
| --- | ---: | ---: |
| 1 | 8,444 | 193,552,384 |
| 2 | 11,255 | 201,379,840 |
| 3 | 11,637 | 194,125,824 |
| 4 | 10,263 | 201,682,944 |

I stopped stable-to-Rust source generation at 1,200 s wall time
(709.27 CPU seconds, 952,369,152 peak working set bytes). No generated
file or diagnostic appeared. Both timed-out Node children were stopped
by a PowerShell watchdog using process start time and WaitForExit,
then Kill (launcher exit 255). Other generation probes ran to completion
without a deadline. The Cargo and native timing commands above are the
remaining procedure, untested here. No current-release Rust timing or
cross-mode output equivalence can be claimed. Compare raw SHA-256 first
on a retry and inspect any diff before normalizing generated identifiers.

## Follow-up order

1. Lower the next refusal in [Lowering refusals in order](#lowering-refusals-in-order),
   a module constant that lowers to a record, then rerun to the next
   one. The helpers and statics of the
   [inventory](#helpers-and-statics-the-compiler-uses) that a run has
   not reached yet are bound as runs reach them.
2. Reduce the ASCII initialization order failure (the function-value
   refusal of `#c1679`/`#c429` is lowered by #4613). Re-run the linked probes before testing CLI
   effects. Neither runtime semantics nor host I/O was exercised by a
   compiler binary. There is no evidence here for widening the host.
3. Repeat native generation alone with a longer budget. Once binaries
   exist, verify a tiny source file, then the path workload. Rotate fresh
   processes on an idle machine and compare outputs before reporting ratios.

The largest successful WASM control was adapted dispatch. No compiler
workload ran in WASM. The first direct blocker was unsupported lowering,
independent of the two preparation timeouts.

## Isolate the CLI entry

The program path through `lower` selects every export when L1 is present,
even with an empty signature table. Removing just the array leaves
`dispatch(commands)`, whose result is callable only at runtime. Accepting
arbitrary computed values as functions would lose the static guarantee.

The opt-in `--cli` probe keeps both exports during normalization and
adds a unary forwarding closure whose frame captures the original main.
This gives the normalizer two uses of the dispatch result. Before lowering,
the probe requires shared references for both original exports, keeps
the module statements and exposes only the forwarding function as main.
Dispatch still runs at initialization. The adapter targets the exact
stable export layout and unary NodeProgram convention. It leaves the
general lowerer, production sources and host unchanged.

```powershell
Set-Content "$dir/cli.f.js" 'const dispatch = commands => x => commands[Number(x)]; export const commands = [1, 2]; export const main = dispatch(commands)'
.\dev.ps1 node $probe "$dir/cli.f.js"
.\dev.ps1 node $probe --cli "$dir/cli.f.js" '[0,1]' '[1,2]'
.\dev.ps1 node $probe --cli fjs/stable.f.js
```

The adapted fixture emitted 71,738 bytes in 10.294 s under load and
returned 1 then 2 on the same instance. It used 1,245,184 linear bytes
and peaked at 200,312 KiB RSS. Its imports matched wrapped dispatch.

Without the adapter the same fixture refused commands in 8.744 s.
A separate source-only trial made commands private in a temporary copy
of stable, initialized a local stable with dispatch and exported
`options => stable(options)`. It was still in normalization at the 300 s
cutoff (190.42 CPU seconds, 782,958,592 peak working set bytes).

The full graph has a sequence before its export object. The adapter
preserves each prefix and changes only the final value. The full run
spent 5.390 s on preparation, 141.491 s resolving and 134.200 s
normalizing. At 281.084 s the shared bindings passed the checks and
3,680 statements entered lowering. I stopped the process at 900 s
(677.70 CPU seconds, 758,624,256 peak working set bytes, exit 255).
A rerun with a five-hour budget showed that lowering does return: after
2,448.566 s it refused `main: #c1679: #c429: a function as a value is
not in this slice`. Its stage table, its witness and the refusals that
follow are in [Lowering refusals in order](#lowering-refusals-in-order).

## Lowering refusals in order

Each run is `node doc/sasha-gil/ir/compiler-wasm.mjs --cli fjs/stable.f.js`
to the first refusal. Timings are diagnostic; other jobs overlapped each run.

| Head | Machine | Lowering | Refusal |
| --- | --- | ---: | --- |
| 32537645 (#4604) | Windows x64, Node 26.15.0 | 2,448.566 s | `main: #c1679: #c429: a function as a value is not in this slice` |
| 87b01a50 (#4613) | Windows x64, Node 26.15.0 | about 36 min (whole run 36 min 33 s) | `#f3289: #c4: #c1: entry is not in this slice` |
| 87b01a50 (#4613) | Linux x64, 4 CPUs, Node 26.15.0 | 933 s (resolve 32 s, FAST 33 s) | same |
| 87b01a50 + #4630 | same Linux | 423 s | same |
| #4634 (entry, hasEntry) + #4630 | same Linux | 534 s | `#f3289: #10 of loop L0 is any.only(array), not any` |
| #4638 (loop widening) + #4630 | same Linux | 532 s | `#f5601: #c440: refMap is not in this slice` |
| #4639 (refMap) + #4630 | same Linux | 434 s | `#f5601: Object.values is not in this slice` |
| #4640 (statics) + #4630 | same Linux | 495 s | `#f5601: tryFold is not in this slice` |
| tryFold branch + #4630 | same Linux | 535 s | `#f5593: #c1449: { checked: f64c, refused: f64c, linked: any.only(null) } is not in this slice` |

The first run's stages: L1 preparation 3.494 s, resolve 91.916 s, FAST
(3,680 statements) 84.343 s, lowering 2,448.566 s, peak RSS 706,984 KiB.
Its two-line witness of the refusal family:

```js
export const g = a => a
export const f = a => g
```

#4613 lowers `#c429` (a recursive module helper read as a value) and
`#c1677` (a recursive local with eight captures), as its description
traces. The next refusal is `#c1`, the `entry` helper of
[`fjs/types/object/entry`](../../../fjs/types/object/entry/module.f.js);
its witness:

```js
import { entry } from '../fjs/types/object/entry/module.f.js'
export const f = (o, k) => entry(o, k)
```

refuses in 1.3 s with `f: #c2: #c0: entry is not in this slice`.

#4634 binds `entry` and `hasEntry` to L1's bodies. The next refusal is a
loop whose state starts as an array literal and later holds any value;
#4638 widens such a parameter only where a round gives a wider value.
The next refusal is `refMap`, the empty reference map of
[`fjs/types/ref_map`](../../../fjs/types/ref_map/module.f.js), which has
no L1 body. #4639 keys a reference map by the reference's address in
the IR heap (the map holds its keys, so no address is reused while it
lives), #4640 binds the statics of the inventory to L1's bodies, and a
branch on it binds `tryFold`. The next refusal is a module constant
that lowers to a record, a product of the IR rather than a value of
`any`; it is to be built as an ordinary object in the heap.

A v8 profile of the lowering of 87b01a50 spent about 55% of its ticks
in the checker's search for a repeated function name, which `typeOf`
re-ran over thousands of functions on every call. #4630 makes it one
pass where the names are distinct.

## Helpers and statics the compiler uses

Leaves of the stable compiler's normalized FAST (87b01a50) that name an
EDAG helper or static, with their counts, and what the program lowering
does with a one-line call of each (`f = (o, k) => ...`, an `any` argument):

| Leaf | Count | Lowering |
| --- | ---: | --- |
| `Object.entries` | 28 | refused |
| `Object.is` | 23 | refused |
| `Math.max` | 23 | refused |
| `Object.fromEntries` | 19 | refused |
| `Number.isInteger` | 18 | refused |
| `Number.isFinite` | 7 | refused |
| `Math.floor` | 6 | refused |
| `Number.isSafeInteger` | 5 | refused |
| `entry`, `hasEntry` | 4 each | refused |
| `String.fromCharCode` | 4 | refused |
| `Object.values` | 4 | refused |
| `refMap` | 4 | refused |
| `structEq` | 3 | not tried alone |
| `Object.keys`, `Math.ceil`, `Math.trunc` | 3 each | refused |
| `Math.abs` | 3 | refused for an `any` argument (`abs of any`) |
| `slice` | 3 | lowers |
| `charCodeAt` | 2 | lowers |
| `Math.clz32`, `Math.imul`, `Math.min`, `Number.isNaN` | 2 each | refused |
| `Math.sqrt` | 2 | refused for an `any` argument (`sqrt of any`) |
| `Math.log2`, `encodeURIComponent` | 1 each | refused |

Of the other forms, `typeof` and `instanceof` lower; `"k" in o` (14) and
`f?.()` (14) refuse; `tryFold` (99) and `memberPresent` (4) were not
tried alone. [L1's builtin module](../../../fjs/wasm/runtime/l1/builtin/module.f.js)
already has bodies for `entry`, `hasEntry`, `slice`,
`String.fromCharCode` and `Object.entries`; nothing binds them yet.
These counts are of distinct FAST nodes, not of calls at run time.

## Bound inlining

A program inlines each helper of a module, a function that the module does
not export, at each call. Where helpers call helpers, one function can
grow past what an engine compiles: V8 refuses a function body over
7,654,321 bytes (`parseFromTokens` of the parser reached 7.74 MB). So
inlining is bounded, by itself: a call whose inlined body has more nodes of
IR than the function's limit is a call of the helper's own IR function,
`#o0` first, of `any` alone, as a recursive helper's `#h` function is. The
helper keeps its body inlined where the call gives more arguments than its
parameters, or an argument that no value of `any` boxes.

Each function starts at 5,000 nodes. After emit the probe measures each
body; one past 90% of V8's limit is lowered again with half its limit,
alone, the others kept as they were, until each fits, or refused by name
at a limit of 0. With 5,000 the parser's largest body is 0.40 MB and the
module 6.0 MB, from 15.9 MB. `--inline-limit N` starts each function at
`N` instead, for experiment rounds.

```powershell
.\dev.ps1 node $probe --inline-limit 20000 --cli fjs/stable.f.js
```

## Self-compile

`--out FILE` saves the binary that the rounds made, and
[run.mjs](../../../fjs/ir/host/js/run.mjs) runs it as the stable CLI:
it instantiates the binary, runs its `init`, calls `main` with the CLI's
options and runs the effect that `main` answers. A self-compile builds the
compiler, has that binary compile `fjs/stable.f.js`, and compares the
output with the JavaScript compiler's, byte for byte:

```sh
node doc/sasha-gil/ir/compiler-wasm.mjs --out compiler.wasm --cli fjs/stable.f.js
node fjs/ir/host/js/run.mjs compiler.wasm compile fjs/stable.f.js wasm.f.js
node fjs/fjs.mjs compile fjs/stable.f.js js.f.js
cmp wasm.f.js js.f.js
```

On Node the runner sets two flags of V8, `--wasm-inlining-budget=60000` and
`--wasm-inlining-factor=12` (5,000 and 3 by default), so that V8 inlines
more of the binary's small functions. With them the compiler of
`fjs/ir/build` built itself to C in 616.6 s and 639.0 s where it took
683.1 s and 701.0 s without (2026-12-28, main 2a49bd1e, Node 26.15.1, the
two on one core in turns, two cores), with the same output and 1.8 GB
either way. In Bun and Deno it sets none.

With `--trap-reasons` as well, the saved binary is a debug build: a trap of
it, in `init`, `main` or a step of its effect, reads as its site,
`where: reason`, in both scripts ([host-contract.md
R8](host-contract.md#5-rules)). It is slower, so a timed run leaves it out.

With `--target c`, `--out` names a directory, which gets the C of the
compiler for a native build ([c-backend.md](c-backend.md), slice c6).

The binary is a release build: the [assume pass](../../../fjs/ir/assume/module.f.js)
takes away the tests that the runtime makes of its own data, whose traps
are marked `assumed`: the length of a block within its capacity, the form
of a string's box, a count that is 0, a second free. With `--checked` they
stay, and a broken invariant traps where it is met; a debug build is a
checked build. On the compiler compiling `fjs/compiler/tokenizer/module.f.js`
(2026-12-22, the checked IR of bf443150 with the same tests taken away,
4 cores, runs side by side) a release build took 155.5 s where a checked
one took 180.7 s on Node 26.15.1, and 67.8 s where it took 81.5 s built
through C with ThinLTO; the output was the same. The two builds of
this driver itself from c3d369b5 with this change (2026-12-23, 26,578,803
and 26,579,887 bytes) took 125.6 s and 138.1 s, then 137.9 s and 155.3 s,
side by side, and each wrote what Node's own compiler writes.

The runner passes the binary the stable CLI's options as plain data: the
arguments, the environment and the repository root (its streams and test
context are host objects, which no program owns). So `INIT_CWD` still picks
what a `compile` with no file checks. Witness, with r22's binary: from the
root, `INIT_CWD=$PWD/fjs/types/btree` with `compile` and no file prints
`.f.js: 14 checked` for both `node fjs/fjs.mjs` and the runner. The output
is identical, the run takes 129 s and peaks at 592 MiB.

The runner gives back each effect step as it goes: it keeps the next
continuation and releases the step before it. The host holds an answer
that holds IR functions as long as the scope it was borrowed in, so
otherwise every effect of the run keeps one of the Heap's 4,029 root
entries until the program ends. The stage-3 binary (built from the stage-1
bundle) has 2,855 constant roots and ran out after about 1,170 steps; with
the release its live roots stay at 2,858.

The whole compiler lowers only with D1 (#4746), which is the lowering's
default; without it (`d1: false`) the lowering refuses a record literal that an array holds
(`rust/serializer`'s `stepTask`). Every member function that the compiler
calls has its L1 body: a missing one is a refusal, never a dynamic call
that throws when it runs.

The build takes about 1.3 to 1.7 hours of lowering and 8 to 10 GB of RSS;
the self-compile about 3.3 hours in Bun or V8, under 0.8 GB, against 714 s
for Node 26 on the JavaScript compiler. Bun needs a deep stack (`ulimit -s
4000000` and `BUN_JSC_maxPerThreadStackUsage=3500000000`). On 2026-12-19
the first self-compiles, in Bun and in V8, gave output byte-identical to
Node's (1,258,404 bytes), from a tree that was this probe with D1 and the
L1 member bodies, before they were on main. That output is not a binary
fixpoint: building a compiler from it is the next bootstrap stage.

### The IR compiler builds itself (2026-12-28)

The stages above are of the CLI, whose output is JavaScript. The `build`
command ([`fjs/ir/build`](../../../fjs/ir/build/module.f.js)) is a program
of FunctionalScript too, so its binary can build itself to C and to
WebAssembly:

```sh
ulimit -s unlimited
node --stack-size=60000 fjs/ir/build/main.mjs build fjs/ir/build/main.f.js compiler.wasm --target wasm
node --stack-size=60000 fjs/ir/host/js/run.mjs compiler.wasm build fjs/ir/build/main.f.js self.wasm --target wasm
cmp compiler.wasm self.wasm
```

The two files are the same bytes, so the binary that runs is the fixed
point of its own build. To C, without `--target`, the 75 files are those
that Node writes. It holds on three configurations, one run each, all
release builds with the default inline limit, on Node 26.15.1 and 4 cores.
The build now takes the narrow strings where its arguments do not say, so
for a row of the stock ones both builds take `--strings stock`:

| Revision | Strings | Bytes | SHA-256 | To WASM | Peak |
|---|---|---|---|---|---|
| `858e5269ee` (#5074) | stock | 37,024,793 | `7d02425471e9448e0c3cf84334ce405d9b2e83dd20783a510dd336b873b8e734` | 1,159 s | 7.3 GB |
| `main` `eb6adfe647` with step 8's part 3 | stock | 37,341,976 | `eef6d0c32620e584740f9247198056a6286d161fab9780312cb9c1a564b619ae` | 997 s | 7.4 GB |
| the same | narrow | 37,001,686 | `6fc13e9f01b1a0ca68235fa43c65b9bababbe36232eeefff9d114c3898446887` | 990 s | 6.9 GB |

The times are rough, since other work ran beside them. The runs were on
V8 alone.
