# Inside the Code IR checker

A constant named `j` calls `g`. The body of `g` calls `h`, and `h`
reads a constant named `k`. Every signature agrees. Why does the checker
report `j: k is read before init evaluates it`?

The answer depends on three different kinds of information. A term has a
type in a local scope. A function has effects that depend on its callees.
A module has an initialization order. Start at the bottom of the
[checker](../check/module.f.js), where its public functions choose which
of those questions to answer. The names below are search terms in that file.

## Choose an entry point

- **`typeOf(scope)(term)`** answers a producer's local question. For
  example, lowering can ask for operand types before choosing how to
  implement subtraction. The scope supplies local types, functions,
  imports and optional constants. Supplying a result type also installs
  the function's `return` label. A constant initializer has no such label.
  The query checks the supplied scope and returns just the root type on
  success. It cannot establish initialization order from this information.
- **`checkPlain(m)`** calls `checkStage(m, false)`. It returns a typed
  module with inferred failure effects. A producer may still read a
  managed value repeatedly. Some operations reserved for the lifetime
  pass are illegal here. This is the input check inside
  [lifetime](../lifetime/module.f.js).
- **`check(m)`** types the module as `checkStage(m, true)` does, then
  runs `checkOwnedSplit` on success. It returns the typed module if
  ownership also checks out.
  It never inserts a missing copy or release. A hand-written owned
  module can go straight here.

Both module checks return the same [Checked shape](../types.ts). To know
whether ownership was verified, follow the call that produced the value.
The [WASM runner](../wasm/testlib.mjs) calls `check` before emission.

## Follow a binding through term

Consider this illustrative body in a function with parameter `x: u(8)`.

```js
['let', 'y', ['get', 'x'], ['get', 'y']]
```

1. The `let` case rejects an already-bound name. It checks the
   initializer as a value in the original environment.
2. The first `get` looks up `x` in `env.locals`. It yields a typed
   pair whose first element is the byte range.
3. The recursive call for the body receives a new environment with
   `y` bound to that range. The second read now succeeds.
4. The checker keeps both typed children. The body's type becomes the
   type of the entire binding.

Replacing the initializer with `get('y')` makes the first lookup fail
because the binding has yet to enter scope. Naming the binding `x`
instead fails earlier, at the duplicate-name check. For a branch, follow
the environments separately into the arms, then look at the result join.
The [comparison rules](../check/refinement/module.f.js) explain which
integer bounds can change inside each arm.

## Follow a module through checkStage

First the checker indexes interfaces, functions and constant types.
It checks module-defined type hooks, scope, inline and slot restrictions,
then export and constant declarations. For example, the name `init` is
reserved for evaluating constants. A missing exported function can be
reported before an invalid expression in an unrelated body.

Next `checkFn` and `checkConstant` type the bodies and initializers.
All declared constant types are visible here. That explains how the
opening example can pass local typing even though evaluating it would
read an unavailable value.

### Which constants can an initializer read?

Find the two-hop example in the [checker proofs](../check/proof.f.js)
by searching for `j: k is read before init evaluates it`. The declarations
put `j` first and `k` second. The checker works backward from the read.

1. `uses` records that `h` reads `k` and that `g` calls `h`.
2. `readings` propagates reads through calls until the sets stop growing.
   Now `g` may read `k` as well.
3. `unordered` combines the direct reads of the initializer for `j`
   with the reads of its callees. The position of `k` is greater than
   or equal to the position of `j`. That comparison rejects both a
   forward read and a self-read.

Moving an independent initializer for `k` ahead of `j` satisfies this
dependency. Moving the definition of `h` has no effect on constant order.

Taking a function address with `code(g)` does not execute its body.
Calling that address with `call_ref` does. For an unresolved target,
the analysis includes every function whose address the module takes.
If imports can supply code values, the candidate set expands to all
module functions. This explains a possible refusal even when one
particular execution would choose a safe target.

A separate check, `uncoded`, compares the types reconstructed by
`code_at` with those retained by `code_bits` and restricts where a
reconstructed pointer can flow. See the [code proofs](../check/code.proof.f.js).

### Which functions may fail?

`failures` walks a typed body and collects two things, a mark for each
direct failure and the names of local callees. An ordinary trap gives a
mark. A trap marked `misuse` does not. An imported call uses the interface declaration.
A match that needs a tag test can also invoke a kind function, even
when the source contains no explicit call. An unresolved indirect
call conservatively counts as a possible failure.

`failing` starts from the functions that fail by themselves and goes to
their callers. Imagine that `h` can trap, `g` calls `h`, and `f` calls
`g`. It marks `h`, then `g`, then `f`, and reads each call once. A
recursive cycle without any source of failure stays unmarked. Thus `fails: false` says nothing
about termination.

This result constrains the module's own duplication and release hooks.
The lifetime pass may insert calls to them after failure inference.
Allowing such a hook to fail could silently change the caller's effect.
The checker also checks the placement of counting calls inside hooks
and the special allocation mark on `heap.alloc`.

## When typing succeeds but ownership fails

The [owned checker](../check/owned/module.f.js) tracks which owners
remain available and which owners a borrow depends on. The same typed
read can lend a value to a borrowing parameter or move it to an owning
one. The surrounding operation determines which happens.

Search the [owned proofs](../check/owned/proof.f.js) for
`x is used after it was consumed`. Both calls to `eat` agree with its
signature. After the first transfer the second call has no owner to
give. To investigate a failure like this, compare the plain body with
the output of the [lifetime pass](../lifetime/proof.f.js), then follow
the failing path as in the [loop walkthrough](./semantics.md).

## Check provenance before sealing

The `brandOf` and `as` checks distinguish an integer range from a
trusted introduction of `CodeUnit`, `Unit7` or `Id6`. A dedicated intro
accepts an in-range literal or an operand of the required width inside
an `extractsCodeUnits` function. Ordinary `as` cannot introduce a brand.

For a counted seal, the checker also checks the origin of the carrier:
a new owner, an accepted address-free pack, or a copy arranged by the
lifetime pass. A small integer range alone does not establish that the
bits contain no counted reference. See the counted-seal cases in the [checker implementation](../check/module.f.js)
for the exact restrictions.

[Back to the guide](./README.md)
