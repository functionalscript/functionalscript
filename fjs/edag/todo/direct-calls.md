## Call a known callee directly

**Priority:** P4
**Status:** open — an optimization left for a measurement, retargeted
from the lifting printer's `nanvm/lib/todo/static-runtime-calls.md`, which
went with that printer
([`../../js/runtime/README.md`](../../js/runtime/README.md), "How NaNVM
finds it")

### Problem

The ordinary backend ([`../rust/module.f.js`](../rust/module.f.js))
prints a module-scope function another body calls — `found` in
[`../../js/runtime`](../../js/runtime/module.f.js), which `startsWith`'s
body calls — as a static function held in a slot, and the body that calls
it captures the slot in its frame and calls it as user code calls any
value, `_frame.view(0).call_args(Values::new(&[…]))`, through the frame, a
check that the slot holds a function, and that function's code pointer
(`nanvm/lib/tests/test/gen.runtime.rs`). The callee is known when the module
is printed: the slot is filled by one function literal and nothing else.
The printer could print that literal's closure called directly; it does
not yet, since the design principles rank simplicity above an
optimization no measurement has asked for.

A module-level loop function needs nothing here: a function of the shape
`r => COND ? self(NEXT) : r` uses [common tail-loop lowering](../to_fast/README.md#tail-call-eligibility)
wherever it is written, a module's scope included.

### Proposal

Measure first. If a body's calls of a known callee show up, print a
`['()', ['frame', i], args]` whose slot one function literal fills as a
direct call of that literal's closure, the arguments built as the array
they are, and nothing else changes: the slot keeps the value for the
reads that need one.

A first number, from the measurement of
[a default beside a rest parameter](../../../spec/todo/3125-default-parameters.md):
a loop of 10 000 000 rounds, each calling a module-scope
`(a, b = 1) => a + b` twice, takes 2.34–2.36 s compiled to Rust and
0.045–0.056 s in Node on the same machine, at `73d80ae7`. That is about
117 ns a call with the loop around it, and a profile of the executable
(`perf`, 2 000 samples a second) gives the call little of it:

| share of samples | where |
|---|---|
| 76% | `+` and `-`: four and one a round, about 40 ns and 20 ns each |
| 11% | copying and dropping values |
| 7% | the path of a call: `call_refs`, `call_args`, and the reads of the arguments |
| 5% | the callee's own body |
| 2% | the loop |

The callee there is a function no frame holds, so the output names it
(`Any::call_refs(&Function::from_static(&FUNCTION_6).to_any(), &[…])`),
and the 7% is about 8 ns a call. Calling the closure directly can win no
more than that, and until the arithmetic costs less it would not show in
a measurement.

Real code gives a call more, and little of that to the dispatch. The
compiler compiled to Rust and run on `fjs/compiler/tokenizer`, 306 s at
`4020f89a` against 25 s in Node, spends 19% of the run on the path of a
call. The samples are counted by address: the names `perf` prints for
inlined frames are wrong in this executable.

| share of the run | where |
|---|---|
| 5.7% | dispatch: `call_refs`, `call_args`, the check that the callee is a function, and the read of its code pointer |
| 6.8% | the reads of the arguments |
| 6.6% | the reads of the captures: `Function::frame`, then `item` or `lend` |

Making closures is 3.4% more. An instruction count of the same
executable compiling `fjs/types/btree/find` (`callgrind`, 14 million
calls) puts a call at about 55 instructions of dispatch, 80 of argument
reads and 55 of capture reads, of the 1240 the program runs for each
call it makes. A direct call removes the dispatch alone, so 5.7% bounds
it here. The reads are more than twice that, and a direct call leaves
them as they are: each goes through `Values::lend`, which picks one of
four layouts, and about half of them copy the value they read.

### Related

- [`../rust/module.f.js`](../rust/module.f.js): the printer, and
  `loopClosure` in it.
- [`../../js/runtime/README.md`](../../js/runtime/README.md): how a
  compiled module and the runtime value reach each other.
