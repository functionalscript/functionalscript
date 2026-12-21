## Hoist call-invariant terms

**Priority:** P3
**Status:** open — design only; the owner has picked the options below. The chosen method is lazy: compute the term at first use and cache it in a module global. No termination proof is needed. Implementation waits until the missing-argument arity work and the js/ast quadratic work are done.

### Problem

`fjs compile` writes Rust from the module's evaluated value. As each
module loads, [`edag/host/precompute`](../../edag/host/precompute/module.f.js)
evaluates a closed node — one that reads no argument, rest, or `self` —
within 100 000 steps
([`compiler/transpiler`](../../compiler/transpiler/module.f.js)). A call
such as `expensive(2000)` inside `run` becomes the number it answered, and
every later call of `run` adds that number.

The IR lowering reads normalized FAST of the graph
([`from_fast/testlib.f.js`](../from_fast/testlib.f.js) `sourceOf`: parse,
EDAG, [`to_fast`](../../edag/to_fast/module.f.js)), before preparation.
It does not read the precomputed value. A module definition that is not a
function already becomes a constant `#c0`, `#c1`, … which `init`
evaluates once
([`from_fast/README.md`](../from_fast/README.md),
[`constants.f.js`](../from_fast/constants.f.js)). The same computation
written inside a function stays in that function. The lowering inlines a
function the module does not export, and a function inside a function, at
each call, so a closed helper in a loop is the helper's body on every
iteration.

A comparison of FAST to Rust and IR to WASM reported Rust up to 2000
times faster on a program that recomputes an expression independent of
the function's arguments. The page
https://claude.ai/artifact/5XhH7eMknSWSZhcfFUeKn1 could not be read from
this session: the fetch returned only the notice that the content is
user-generated, and a browser was stopped by a Cloudflare check. The
figure 2000 is that report's, unread here. The measurements below are
from this repository at `d741ecc68197b710bfa6e1bacd35fb03e38aa9b5`. They
show the slowdown. They do not reach 2000.

The lowering driver
[`from_fast/module.f.js`](../from_fast/module.f.js) is 130213 bytes of a
131072-byte cap at that commit. A hoist pass, when it is written, belongs
in its own module. This note adds no implementation.

### Witness

The same source on both paths. `expensive(2000)` does not read `n`.
`run(2000)` answers `4000000`.

```js
const expensive = limit => {
    let s = 0
    let i = 0
    while (i < limit) {
        s = s + 1
        i = i + 1
    }
    return s
}

export const run = n => {
    let s = 0
    let i = 0
    while (i < n) {
        s = s + expensive(2000)
        i = i + 1
    }
    return s
}
```

At `d741ecc6`, `fjs compile` of that module writes Rust whose `run` adds
`2000` and keeps one loop. The same limit of `10000` keeps the call:
this loop shape folds at `9000` and does not fold at `10000`, under the
100 000-step budget.

Typed lowering (`run` of `f64` to `f64`, no runtime) prints the inner
loop in place:

```
fn run(n: f64) -> f64 =
    loop L0 (#0: f64 = 0.0, #1: f64 = 0.0)
        if lt(#1, n)
        then
            br L0
                {
                    #0:
                        add(
                            #0,
                            loop L1 (#2: f64 = 0.0, #3: f64 = 0.0)
                                if lt(#3, 2000.0) then br L1 { #2: add(#2, 1.0), #3: add(#3, 1.0) } else #2
                        ),
                    #1: add(#1, 1.0)
                }
        else
            #0
```

The control moves the same call to a module definition,
`const table = expensive(2000)`, and reads `table` in the loop. Typed
lowering then prints `const #c0` whose value is that loop, and `run`
reads `self.#c0`. A linked program does the same: `bracket.body.run`
keeps `loop L1` for the witness, and reads `self.#c0` for the control.

Times are the best of three runs of `run(2000)`, after one warmup, on
Linux x86_64, Node 26.15.0, rustc 1.100.1 release, at `d741ecc6`. Rust
loads the compiled module on NaNVM and calls the `run` export. Typed IR
lowers, runs [`lifetime`](../lifetime/module.f.js), checks, emits WASM,
and calls `init` before `run`. A linked program lowers with no signature
table over L1, then the same passes, and reads the boxed result.

| Path | Witness, ms/call | Control `table`, ms/call |
| --- | --- | --- |
| Rust from `fjs compile` | 0.136 | 0.136 |
| Node, the `.f.js` itself | 1.552 | 0.003 |
| Typed IR to WASM | 2.539 | 0.004 |
| Linked program to WASM | 2.554 | 0.015 |

On the witness, the linked program is about 19 times the Rust time
(2.554 / 0.136). On the IR path alone, the witness is about 170 times the
control (2.554 / 0.015). Node shows the same gap: it recomputes the
closed call, and a module-level `table` does not. The missing step is
the one Rust already takes for a closed call inside a function, and the
one the IR already takes for a module definition.

A second source replaces `expensive(2000)` with `expensive(20000)`,
which Rust leaves unfolded. `run(2000)` then answers `40000000`. Rust
took 3071.686 ms/call, Node 15.126, typed IR 25.438, the linked program
25.162. That source is the control for a call the step budget does not
fold. It is a different program from the witness.

Reproduce the witness from the repository root, with the module saved as
`hoist-witness.f.js`:

```sh
./dev.sh npm start compile hoist-witness.f.js hoist-witness.rs
```

The written `run` adds `2000`. Lower the same text with
[`sourceOf`](../from_fast/testlib.f.js) and
[`lower`](../from_fast/module.f.js), print it with
[`print`](../print/module.f.js), and the inner loop is still there.
Call `init` before timing a module that has constants.

### A closed loop that may not terminate

`1 / 0` is `Infinity`. The witness with `expensive(2000)` replaced by
`expensive(1 / 0)` is still closed, pure, and free of `throw`. At
`d741ecc6`, typed lowering accepts it, `checkPlain` accepts it, and the
checked `run` has `fails: false`. `run(0)` answers `0` on Node and on
that WASM: the outer loop never calls `expensive`. `fjs compile` of the
same module leaves `$0(1 / 0)` in `run`. Precompute stops a closed call
that does not finish inside the step budget and leaves that node where
it is.

The same loop written as a module definition,
`const table = expensive(1 / 0)`, is evaluated when the module loads.
`fjs compile` of that module did not finish within 8 seconds, and wrote
no `.rs`. Module initialization is not covered by the step budget
([precompute closed nodes](../../edag/todo/precompute-closed-nodes.md)).

The checker's `fails` bit says the term does not throw or trap. It does
not say the term returns. Moving this loop into `init`, into the making
of a closure, or to the entry of `run` makes a module or a call that
returns today run forever, including `run(0)`, which never reached the
loop. A candidate therefore needs more than purity, ownership, failure,
and independence of the arguments.

The witness `expensive(2000)` does terminate, and the divergent form
does not. A pass that sees only a closed numeric loop cannot tell them
apart. The owner had picked the termination restriction: the pass hoists a
term only when it can show that term returns, and leaves every other
loop and call in place. `fails: false` is not that proof. That
record stays. The chosen method is now lazy, so a termination proof
is not required. A divergent term diverges where it did before. An
unused term costs nothing. The divergent witness stays in `run`, so
`run(0)` still answers `0` and the module still initializes.

### Which terms count as invariant

A term is a candidate when all of these hold of the term and of every
operand it evaluates:

- **Pure.** It reads and computes. It writes no heap slot the rest of
  the module can observe, and it performs no effect. The cache the
  chosen method writes is module state of the pass, not a write of
  the candidate term.
- **No own result and no linear result.** The value it answers is not
  owned and is not linear. A later use may read it again. An owned
  value is consumed once; a linear value has no `dup` and no `drop`
  ([`lifetime`](../lifetime/module.f.js)). Lifting either into a place
  that outlives one call changes who owns it.
- **No throw and no other failure.** The checker's `fails` stays false:
  no `throw`, and no call of a function that may fail. A closed term
  that can fail keeps its place, so the failure still happens on the
  call that reaches it, with the same value.
- **Independent of the call.** It reads no parameter, no rest, and no
  `self` of the function that holds it. A loop index, a parameter, and
  a value derived from either stay where they are.
- **Shown to terminate.** The owner had picked that the pass hoists a
  term only when it can show that term returns. Evaluating the term at
  `init` happens even when the original program never reached the
  term. `fails: false` does not establish that the term returns. The
  chosen method is lazy, so a termination proof is not required. A
  divergent term diverges where it did before.

The first slice also requires that the term read no capture. A
capture-dependent term waits for the later slice that puts a value in
a closure frame.

A candidate of the first slice may still read a module constant, a
literal, or another candidate. `expensive(2000)` on the witness is
a candidate for lazy caching: the inlined body is a numeric loop, it
answers an `f64`, it cannot fail, and it reads no parameter and no
capture. The first use computes it and caches it. `expensive(n)` is
not a candidate: it reads `n`. `expensive(1 / 0)` is closed and
cannot fail. Under the lazy method it diverges where it did before:
`run(0)` never uses it, and a use that reaches it diverges there.

Allocation is refused for now. A fresh array or object is pure in
FunctionalScript and, under the
[value-identity proposal](../../../spec/todo/value-identity.md), two
calls may share one equal value. The criterion above refuses that term
when the lowering's result is an owned `any`. Precompute today lifts
such a value into a capture. The owner accepts refusing an owned or
linear result for now, and does not hoist an allocating term whose
result is owned.

What this pass leaves in place, even when the term is closed:

- a term that may fail, including `throw` and a call the checker marks
  `fails`
- a term whose result is owned or linear, including an allocating term
  whose result is owned
- under the earlier termination restriction, a loop or a call the
  pass cannot show returns. The chosen lazy method does not need that
  proof
- a read of a mutable binding, which normalized FAST has already turned
  into a loop or a local
- `self` and a function-group body, as precompute does today
- a term that reads a capture, until the later frame-slot slice

### Where a hoisted value lives

Two places already exist.

**A module constant.** `#c0`, `#c1`, … are evaluated by `init`, in
order, before any export runs. A constant is a borrow. The lifetime
pass makes the constant own its value, and a use that takes the value
over is a `dup`
([`lifetime`](../lifetime/module.f.js)). A constant that may hold a
block of the IR heap is rooted by
[`rootConstants`](../from_fast/link/module.f.js) so a recount does not
free it. The witness control already uses this place: `#c0` holds
`expensive(2000)`, and every call of `run` reads it.

A term that reads neither a parameter nor a capture becomes a module
global, computed at first use and cached. Two functions that compute
the same closed term share one global. If evaluation traps, the cache
stays empty.

**A per-closure slot.** In a program, a function that is a value keeps
its captures in a frame
([`from_fast/README.md`](../from_fast/README.md#closures)). A term that
reads those captures and no parameter is the same on every call of that
one closure, and different for the next closure of the same code.
Precompute already treats a defined frame as constant and lifts such a
node into one more capture. The IR equivalent is a value computed when
the closure is made, stored in the frame, and read with
`Functions.frame`.

A module constant is the wrong place for a capture-dependent term: the
constant is one value for the module, and the capture differs per
closure. A frame slot is more than a closed numeric term needs: the
witness capture set is empty. The chosen lazy method computes that
value at first use.

The owner picked this split, with the frame slot deferred:

- no parameter and no capture: a module global, computed at first use
  and cached
- captures and no parameter: left in the body for the first slice. A
  later slice may store the value in that closure's frame, computed
  when the closure is made
- any parameter, rest, or `self`: left in the body

The owner had picked that the hoisted term is evaluated by the IR at
the place that holds it: `init` for a module constant, and, in the
later slice, when a closure is made. The pass does not substitute a
value computed on the host ahead of time. The chosen method is lazy:
compute the term at first use and cache it in a module global.

A term inside a loop that does not read the loop's parameters is still
independent of those parameters. Lifting it out of the loop, to a
constant, evaluates it even when the loop runs zero times. Under the
earlier pick, that move is sound for termination only when the pass
can show the term returns. The chosen lazy method evaluates the term
at first use, so a loop that never runs never evaluates it. The
witness spends its time in that inner loop.

### Ownership, lifetime, and the inline pass

The hoist runs on the plain stage. In that stage a sealed value may be
read as often as the term needs, and nothing copies or drops it. The
[lifetime pass](../lifetime/module.f.js) then inserts `dup` and `drop`.
A new constant is a borrow there, the same as `#c0` today. A lazy
cache is a module global. A read checks the flag, and the first use
writes the cached value. If evaluation traps, the cache stays empty.
A frame slot, when a later slice adds one, is a capture the closure
owns, read as the other captures are.

Because candidates answer neither an owned nor a linear value, the
lifetime pass does not have to invent an owner for a value the body used
to compute and drop inside the call. A later widening that hoists an
owned `any` has to say who owns the constant or the frame slot, and
`rootConstants` has to see every new constant that may hold a heap
block. That widening is outside the criterion above. The owner accepts
refusing an owned or linear result for now.

The lowering already inlines a function the module does not export, and
a nested function that is only called, while it lowers the body. After
that, `expensive(2000)` on the witness is a loop in `run`, which is the
term a hoist pass sees. The separate
[inline pass](../inline/module.f.js) copies only a call whose function
is hinted `inline: 'always'`, after linking and before lifetime. A copy
can expose a term that was closed in the callee and is closed at the
call once the argument is a literal or a constant. A hoist that runs
before that pass misses those terms. A hoist that runs after it sees
them, and the lifetime pass then counts the reads of the new constants
together with the inlined bodies.

Inlining a call whose argument does something binds that argument to a
local first. The hoist looks at the term after that binding, so the
argument is evaluated once whether or not the result is hoisted.

### Lowering pipeline order

Today, from the inside out, a program is
([`from_fast/module.f.js`](../from_fast/module.f.js) `linkProgram`,
[`guide/compilation.md`](../guide/compilation.md)):

1. Lower selected functions from normalized FAST. Unexported helpers
   and nested calls are inlined here. Module definitions that functions
   read become constants.
2. [`link`](../from_fast/link/module.f.js) the L1 definitions the
   program reaches.
3. Rewrite records, then [`literals`](../from_fast/literals/module.f.js),
   which already lift a boxed number literal to a constant `init` makes
   once.
4. [`rootConstants`](../from_fast/link/module.f.js).
5. Link Any, String, and the heap.
6. Bracket each host entry.
7. [`inlineHinted`](../inline/module.f.js).
8. [`lifetime`](../lifetime/module.f.js), then the owned check, then
   emit.

A typed module with no runtime stops after step 1, apart from
`literals` on the module it returns, and still needs lifetime before
emit when a sealed value appears. The witness is numeric, so the typed
path shows the inner loop with no linker involved.

The owner picked the slot after `inlineHinted` and before `lifetime`.
The hoist belongs on the plain stage, in its own module, after the
bodies it inspects are the bodies that will run, and before lifetime
assigns ownership. `rootConstants` currently runs before Any is
linked, because rooting a constant introduces a call of Any. A
constant the hoist adds after that point is rooted by the same rule:
the pass roots any new heap constant it adds.

The same pass runs on a typed module and on a program. A typed module
has no frame, so only module globals arise.

The pass does not belong in
[`from_fast/module.f.js`](../from_fast/module.f.js). The driver calls
it, as it calls `literals` and `inlineHinted`.

### Proposal

Add a plain-stage pass, in its own module, that replaces each invariant
term of the first slice with a read of the module global that caches
its value. The first use computes the term and stores the result. A
later read checks the flag and returns the cached value. If evaluation
traps, the cache stays empty. Module-level closed definitions already
become constants that `init` evaluates; the pass covers the same terms
inside functions. The terminating witness can become a read of that
cache. The divergent witness still lets `run(0)` return `0`, because
an unused term costs nothing, and the module still initializes.

No code lands with this note. The chosen method is lazy.
Implementation waits until the missing-argument arity work and the
js/ast quadratic work are done. A later pull request writes the pass.

### Choices the owner picked

The owner picked options 1, 2, 5, and 9. The other recommendations
stand for now.

1. **Evaluate the hoisted term in `init`, or when a closure is made.**
   The owner had picked this. The chosen method is now lazy: compute
   the term at first use and cache it in a module global. The pass
   still does not evaluate the term on the host ahead of time.
   Closure creation remains the evaluation site for a later frame
   slot, which the first slice does not add.
2. **First slice: module constants only, for terms with no capture.**
   The owner picked this split. Under the chosen lazy method, a term
   that reads no capture and no parameter becomes a module global,
   computed at first use and cached. A capture-dependent term stays in
   the body. A later slice may put that value in the closure's frame.
3. **Share one constant for the same closed term.** Two functions that
   compute the same closed term share one module global. Accepted for
   now.
4. **Refuse an owned or linear result.** The pass does not hoist an
   allocating term whose result is owned. Accepted for now.
5. **Pipeline slot.** After `inlineHinted` and before `lifetime`. The
   pass roots any new heap constant it adds.
6. **Leave a failing term in place**, so the call that reaches it still
   fails. Accepted for now.
7. **Keep `self` and function-group bodies out**, as precompute does
   today. Accepted for now.
8. **Run the same pass on typed modules and on programs.** A typed
   module has no frame, so only module globals arise. Accepted for
   now.
9. **Termination restriction.** The owner had picked: hoist only a
   term the pass can show returns. Leave every other loop and call in
   place. `fails: false` is not that proof. That record stays. The
   chosen method is lazy, so a termination proof is not required. A
   divergent term diverges where it did before. The divergent witness,
   `expensive(1 / 0)` inside `run`, still lets `run(0)` return `0`,
   and the module still initializes.

### Two methods

The owner had picked evaluation in `init`, with a termination
restriction. That record stays. The chosen method is lazy. The
bounded `init` method is the option that was not chosen.

**Lazy — chosen.** Compute the term at first use and cache it in a
module global. No termination proof is needed. A divergent term
diverges where it did before. An unused term costs nothing. Cost: a
flag check per read, and mutable module state. If evaluation traps,
the cache must stay empty.

**In `init` — not chosen.** Hoist only non-recursive terms whose
loops have a constant step and a known bound, with a cap on total
iterations, so both `expensive(1 / 0)` and `expensive(1e12)` stay in
place.

### Tasks

- [x] Owner picks the options above
- [ ] A later pull request implements the pass in its own module, with
      proofs, and leaves [`from_fast/module.f.js`](../from_fast/module.f.js)
      as the caller
- [ ] The witness lowers to a read of the hoisted value, and the
      control stays a constant
- [ ] The divergent witness, `expensive(1 / 0)` inside `run`, still
      answers `run(0)` with `0`, and the module still initializes
- [x] Record which nontermination choice the owner picked
- [x] Sasha picks the lazy method in [Two methods](#two-methods):
      compute the term at first use and cache it in a module global.
      No termination proof is needed. If evaluation traps, the cache
      must stay empty.
- [ ] Implementation waits until the missing-argument arity work and
      the js/ast quadratic work are done
- [ ] Measure the flag-check cost per read on the benchmark before
      asking for a merge

### Related

- [Precompute closed nodes of a function body](../../edag/todo/precompute-closed-nodes.md)
  — the reduction `fjs compile` already applies before writing Rust
- [Allow sharing of equal values](../../../spec/todo/value-identity.md)
  — the bound on sharing a hoisted object or function
- [From normalized FAST](../from_fast/README.md) — constants, inlining,
  and closures
- [From normalized FAST to WASM](../guide/compilation.md) — the pipeline
  this pass would join
- [Literals made once](../from_fast/literals/module.f.js) — the existing
  plain-stage lift of a boxed number to a constant
- [`fjs/AGENTS.md` § Hoist call-invariant computations](../../AGENTS.md#hoist-call-invariant-computations)
  — the source rule the compiler does not yet apply on the IR path
