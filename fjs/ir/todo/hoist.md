## Hoist call-invariant terms

**Priority:** P3
**Status:** open — design only; the owner chooses among the options below before any pass is written. A closed term that may not terminate stays where it stands until that choice is made.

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
apart. Hoisting the witness into `init` is sound only with a termination
argument, or with some other restriction the owner picks below.

### Which terms count as invariant

A term is a candidate when all of these hold of the term and of every
operand it evaluates:

- **Pure.** It reads and computes. It writes no heap slot the rest of
  the module can observe, and it performs no effect.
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
- **Known to terminate, or otherwise barred from moving earlier.**
  Evaluating the term at `init`, when a closure is made, or at function
  entry happens even when the original program never reached the term.
  `fails: false` does not establish that the term returns. Until the
  owner picks a restriction, a term that may not terminate stays where
  it stands.

A candidate may still read a capture, a module constant, a literal, or
another candidate. `expensive(2000)` on the witness is closed, answers
an `f64`, and cannot fail. It is a candidate for hoisting only once a
termination or execution-preservation rule accepts it. `expensive(n)`
is not a candidate: it reads `n`. `expensive(1 / 0)` is closed and
cannot fail, and it may not terminate.

Allocation needs the owner's rule. A fresh array or object is pure in
FunctionalScript and, under the
[value-identity proposal](../../../spec/todo/value-identity.md), two
calls may share one equal value. The criterion above refuses that term
when the lowering's result is an owned `any`. Precompute today lifts
such a value into a capture. Whether the IR does the same is an option
below.

What this pass leaves in place, even when the term is closed:

- a term that may fail, including `throw` and a call the checker marks
  `fails`
- a term whose result is owned or linear
- a term that may not terminate, until the owner picks the restriction
  in the options below
- a read of a mutable binding, which normalized FAST has already turned
  into a loop or a local
- `self`, until the owner decides the open question precompute still
  lists for a recursive closure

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

A term that reads neither a parameter nor a capture can become a new
module constant. Two functions that compute the same closed term can
share one constant, or each can keep its own. Sharing is a size and
identity choice, not a soundness requirement: both orders answer the
same number on the witness.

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
witness capture set is empty, and `init` can compute the value once
when that term is known to return.

Recommended split, for the owner to accept or replace:

- no parameter and no capture: a module constant
- captures and no parameter: a slot of that closure's frame, computed
  where the closure is made
- any parameter, rest, or `self`: left in the body

A term inside a loop that does not read the loop's parameters is still
independent of those parameters. Lifting it out of the loop, to the
function entry or to a constant, evaluates it even when the loop runs
zero times. That move is sound for termination only when the term
returns. The witness spends its time in that inner loop.

### Ownership, lifetime, and the inline pass

The hoist runs on the plain stage. In that stage a sealed value may be
read as often as the term needs, and nothing copies or drops it. The
[lifetime pass](../lifetime/module.f.js) then inserts `dup` and `drop`.
A new constant is a borrow there, the same as `#c0` today. A new frame
slot is a capture the closure owns, read as the other captures are.

Because candidates answer neither an owned nor a linear value, the
lifetime pass does not have to invent an owner for a value the body used
to compute and drop inside the call. A later widening that hoists an
owned `any` has to say who owns the constant or the frame slot, and
`rootConstants` has to see every new constant that may hold a heap
block. That widening is outside the criterion above.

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

The hoist belongs on the plain stage, in its own module, after the
bodies it inspects are the bodies that will run, and before lifetime
assigns ownership. The slot that matches that is after `inlineHinted`
and before `lifetime`. `rootConstants` currently runs before Any is
linked, because rooting a constant introduces a call of Any. A constant
the hoist adds after that point has to be rooted by the same rule, or
the hoist has to run before `rootConstants` and a second hoist after
`inlineHinted` has to root what it adds. One pass after inlining, with
rooting of any constant it adds, keeps the order readable. The owner
may prefer the hoist before linking, so every later pass sees the
constants; that misses terms that inlining of hinted calls creates.

The pass does not belong in
[`from_fast/module.f.js`](../from_fast/module.f.js). The driver calls
it, as it calls `literals` and `inlineHinted`.

### Proposal

Add a plain-stage pass, in its own module, that replaces each invariant
term with a read of the place that holds its value. Module-level closed
definitions already take that path; the pass covers the same terms
inside functions. The terminating witness can become the control: `run`
reads a constant, and the inner loop runs in `init`. That rewrite is
held until the owner picks how the pass treats a term that may not
terminate. The divergent witness stays in `run`, so `run(0)` still
returns.

No code lands with this note. Implementation waits on the choices
below.

### Options for the owner

1. **Evaluate at compile time, or evaluate in `init`.** Precompute
   evaluates a closed node on the host and substitutes the value, within
   100 000 steps, and leaves a node the count does not finish. The IR
   can instead lift the term itself into a constant or a frame slot and
   let `init`, or closure creation, run it. Lifting keeps the
   computation in the IR. Compile-time evaluation
   matches the Rust output, including a primitive that replaces the
   term. The witness is cheap enough for either: `init` running the
   2000-step loop once is the whole gain. Lifting needs a termination
   rule. Precompute's step budget leaves an unfinished closed call in
   the function; an unbounded `init` does not. `expensive(1 / 0)` is
   the case.
2. **Module constant, per-closure slot, or both.** The split in
   [Where a hoisted value lives](#where-a-hoisted-value-lives) is the
   recommendation. A first slice can hoist only terms with no capture,
   to module constants, and leave capture-dependent terms for a later
   slice.
3. **Share one constant or keep one per function.** Sharing reduces
   `init` work and makes two functions read one value. Separate
   constants keep each function's initializer readable on its own.
4. **Whether an allocating term is a candidate.** The criterion above
   refuses an owned or linear result. Accepting an owned `any` means
   the constant or the frame owns one value and every call shares it,
   which the value-identity proposal allows and which changes
   `Object.is` across calls. The witness does not need that.
5. **Pipeline slot.** After `inlineHinted` and before lifetime, with
   rooting of new heap constants; or before linking, accepting that a
   hinted inline can recreate a closed term; or both.
6. **A term that may fail.** Leave it in place, so the call that
   reaches it still fails. Precompute's open question 4 asks whether a
   known failure becomes a `throw` of that value. This note leaves
   failing terms where they are.
7. **`self` and function groups.** Precompute treats `self` as open
   and does not yet precompute a group member's body. The IR pass can
   use the same restriction until those questions are decided.
8. **Typed modules and programs.** The same pass can run on both. A
   typed module has no frame, so only module constants arise. A program
   has closures, so option 2 matters there.
9. **A term that may not terminate.** The pass needs one of these
   before it moves a closed loop earlier than the call that reached it:
   - a termination restriction: hoist only a term the pass can show
     returns, and leave every other loop and call in place
   - an execution-preservation restriction: evaluate the term earlier
     only when every path that reaches the function already evaluated
     it, which leaves `expensive(2000)` inside `run` because `run(0)`
     does not call it
   - an explicit deferral: leave every potentially divergent term where
     it stands, including a loop whose bound is a literal, until a
     later slice adds a termination argument

   The recommendation until that choice is a deferral of potentially
   divergent terms. `fails: false` is not the restriction. The
   terminating witness is the case a later termination rule would
   reopen. The divergent witness is the case every choice has to keep
   returning from `run(0)`.

### Tasks

- [ ] Owner picks the options above
- [ ] A later pull request implements the pass in its own module, with
      proofs, and leaves [`from_fast/module.f.js`](../from_fast/module.f.js)
      as the caller
- [ ] The witness lowers to a read of the hoisted value, and the
      control stays a constant
- [ ] The divergent witness, `expensive(1 / 0)` inside `run`, still
      answers `run(0)` with `0`, and the module still initializes
- [ ] Record which nontermination choice the owner picked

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
