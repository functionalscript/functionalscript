## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `variables` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — two `let`s, one with a pattern, and
assignments in the body and in a guard's block, to the `let`s and to a
parameter — with every output `fjs compile` makes of it: the expression
graph (EDAG), the Rust and the WebAssembly that Rust builds to. Its Run
button calls the default export with `3` and `-2`, as JavaScript and as
WebAssembly, and shows what each call returned or threw.

### What Is Refused

Valid JavaScript, refused by design:

- **An assignment as a value or to a property.** `a = b = 1;`, `f(a = 1)` and
  `o.a = 1;` are refused where their `=` stands; so are `o.a += 1` and
  `f(a += 1)`. Prefix and postfix updates are separate constructs, outside the
  language.
- **A reassigned variable captured by a function held as a value**
  (`reassigned variable captured`), whether the assignment comes before or after
  the function, or sits in an unreachable loop, and even if a logical write is
  never reached. The program is refused rather than read another way. The rule is
  one for a `let` and a parameter: a function that is a variable's whole value
  names itself only until the variable is assigned anywhere.
- **A write across an ordinary invocation boundary that is retained.**
- **`var`.**
- **`export let`:** an export is a `const`
  ([`export let` is refused](../../modules/dev/export-let/README.md)).
- **A compound assignment to a `const` even when it would not write:**
  `const a = 1; a ??= 2;` is refused by the static assignment rule, although
  JavaScript can run it without writing.

An error in both languages, reported earlier here:

- **An assignment to a `const`,** an import or the name a function is declared
  under (`assignment to const`). JavaScript throws at run time; this compiler
  names the slip where it is written. Refused before optimization, unreachable
  code included.

Read rules shared with `const`:

- **A duplicate declaration** is `duplicate id`.
- **A read before the declaration, or in its explicit initializer,** is
  `const not found`. `let x = x;` gets no implicit initial value.

The source writer keeps its explicit refusals for graphs with internal
member-lookup queries or shared values established in lazy regions.

### Links

The refused assignment forms are registered in
[refused constructs](../../todo/refused-constructs.md). Object-content mutation has its own [mutability design](../../design/mutability.md).
The source profiles of the graphs the source writer refuses are tracked in the
[follow-up](../../../fjs/edag/to_fast/source/todo/block-assignment-source-profiles.md),
and the shared representation of branch and loop signatures belongs to the
[FAST binding contract](../../../fjs/todo/compiler-vocabulary-and-modularization.md#fast-contract).

### Design approval

`sergey-shandar` approved named `let` declarations without initializers and
their JavaScript-compatible `undefined` initialization in the
[design session](https://chatgpt.com/local/01a1908b-f970-713f-b7cb-e16f7ffb2006).
This supersedes the earlier initializer-required restriction and closes the
former `3225-definite-assignment.md` proposal. Familiar JavaScript source can
be parsed and lowered through the existing binding model without path
analysis; the tradeoff is allowing the starting value to be implicit.

`sergey-shandar` approved the bounded ordinary conditional joins and partly
returning branches in the
[design session](https://chatgpt.com/local/01a1908b-f970-713f-b7cb-e16f7ffb2006).
The [reachable-block-end issue](../../todo/3210-reachable-block-end.md)
records the separately approved increments and remaining admission limits.

`sergey-shandar` approved assignments in expression blocks and serialization to
that spelling in the
[design session](https://chatgpt.com/local/01a185f1-43c3-7453-babf-5d7d9cc48000).

`sergey-shandar` approved the general binding, capture and loop rules in
[PR #3167](https://github.com/functionalscript/functionalscript/pull/3167#issuecomment-6350745131).
The earlier single-variable `let`/`while` subset was approved in
[PR #2852](https://github.com/functionalscript/functionalscript/pull/2852#issuecomment-6136592213).
The [capture compatibility record](./README.md#capture-compatibility) describes the
extension's replacement of the earlier post-loop capture policy.
