# Inlining and safe substitution

The [inline pass](../inline/module.f.js) can remove a call only if the
copy preserves evaluation order, scope, control flow and typing. A small
example in the [inline proofs](../inline/proof.f.js) shows why even
a one-expression function sometimes needs a new binding.

## Expand two calls

In `basics`, the caller computes `add1(add1(a))`. The helper adds
one to a double and carries the `always` hint. The printed result is

```text
fn f(a: f64) -> f64 =
    let #i1.x = add(a, 1.0)
    add(#i1.x, 1.0)
```

The inner call receives a local of the expected type. The copy can
read `a` directly. The outer call receives a computation. Giving its
result a name preserves the point where it executes, even if a different
callee were to read the parameter twice or ignore it. The number in
`#i1.x` identifies the copy. It does not identify a source parameter.

The pass chooses ordinary calls by the callee's hint. Look for `inlined`
to find that decision. Unhinted functions and those marked `never`
keep their calls. The checker rules out a cycle of forced expansions.
In `nested`, copies contain expanded calls of their own. An exported
helper still needs a definition for external callers even after every
internal call has disappeared.

## Keep names and exits local

A copied binding must not capture a caller's name. The pass chooses a
fresh prefix, renames locals and labels together, and updates the field
names carried by branches that repeat a loop. See `fresh` and `labels`
in the proofs.

A return inside the copied function must resume the caller at the call
site. The pass gives the copy a block with the declared result type and
redirects the return to that block. A block also preserves the result
type when the copied body computes a narrower value. Argument bindings
inside the block keep cleanup in the scope being exited.

## Preserve the facts the checker needs

In the `narrowed` proof, a helper accepts a 64-bit unsigned integer and
returns it if it fits in 32 bits, otherwise zero. The original comparison
narrows a parameter. Consider three calls to that same helper.

- With the local `a`, the copied comparison can test and return `a`.
- With the field `p.w`, the pass first binds `#i0.w` to that field.
  The test and the true arm now refer to the same local.
- With the literal 5 explicitly typed as `u(64)`, it also creates a
  binding. The declared range still needs to narrow at the comparison.

[Flow refinement](./refinement.md) explains the distinction. The checker
installs a range fact on a local read. Substituting a field expression
at every occurrence would remove the place to attach that fact.

The opposite problem appears in `widen`. A narrower argument can lose
variants that the callee's match explicitly names. A block with the
parameter's declared type restores the view the callee was checked
against. If binding a narrower borrowed linear value would require
ownership, the pass refuses the expansion. The [lifetime pass](./lifetime.md)
has no duplication operation that could make that binding legal.

## Why some hooks wait

Ordinary expansion runs on plain IR after linking. Lifetime analysis
can then see all uses introduced by the copies. It also creates new calls
to duplication and release hooks. Expanding those hooks only in the
earlier pass would miss these new call sites.

Look for `inlineHooks` in the [emitter](../wasm/module.f.js) and the
`hooks` cases in the inline proofs. The emitter handles eligible
module-defined duplication and release hooks on checked IR. A kind
hook remains a call. The checker rejects an `always` hint on it.
