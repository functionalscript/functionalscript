## Default parameters

**Priority:** P2
**Status:** wip — parameter and pattern defaults implemented
([parameters](../functions/parameters/README.md),
[destructuring](../bindings/destructuring/README.md)); the earlier parameter
proposal's approval record and the separate parameter-scope follow-up remain

```js
const x = {}
const f = (a, b = x, ...r) => [a, b, r]
const g = ({ name, rows = 8 } = {}) => [name, rows]
export default [f.length, f(1)[1] === x, g()]
```

A default initializer, `= value`, on a parameter and on a name inside a
binding pattern. The semantics are JavaScript's, reached without a new
EDAG node: a defaulted position reads its value once and lowers to
`v === undefined ? value : v`, and a parameter from the first default on
is read as the argument it is, past the function's `length`, which stays
JavaScript's.

### Problem

The compiler formerly refused `(a = 1) => a` and `{ a = 1 }`. The
refusal protected nothing: a default is a
familiar JavaScript convention with a lowering to a conditional and reads
the language already performs, so keeping it out is the kind of
restriction [DESIGN.md §12](../../doc/DESIGN.md#12-preserve-harmless-javascript-conventions)
asks to justify, and nothing justifies it.

It also stands in the way of converting authored modules to `.f.js`. At
`0c9ddf8`, the authored non-proof modules under `fjs/` held 23 parameter
defaults in 14 files, and 7 defaults inside binding patterns, 4 of them in
parameters; the proofs hold at least as many again. Several read a name of
the module around them, `extraValidate = always` and
`checkReferences = ok` in [`fjs/media`](../../fjs/media/module.f.js)'s
`dialectEntry` and `jsonDialect`. A default parameter was the one refusal
of [`fjs/website/demo/code`](../../fjs/website/demo/code/module.f.js)'s
`codeBlock`, a leaf of the
[migration](../../todo/fjs-nanvm-integration.md#current-leaf-migration-fixed-point)
converted once parameter defaults landed. `msg = 'assertion failed'` in
[`fjs/asserts`](../../fjs/asserts/module.f.js)'s `assert` compiles too, and
the module is an `.f.js` since its bare `if` was braced and its call
statements rewritten through the comma
([CONVERTING.md rule 10](../../doc/CONVERTING.md#10-a-call-made-for-its-failure)),
a rewrite [call statements](../functions/call-statements/README.md) have since made
unnecessary; what keeps a proof `proof.f.mjs` now is its functions ending
without a `return`, and its `for` loops ([`fjs/compiler`](../../fjs/compiler/README.md)).

### Proposal

#### Pattern-default implementation approval

The language designer `sergey-shandar` requested pattern-default desugaring in
the [working session](https://chatgpt.com/local/01a1908b-f970-713f-b7cb-e16f7ffb2006),
after confirming that `({ a = 5 }) => a` has `length === 1` and tests the
property value against `undefined`. This approves the pattern-default increment
for declarations and parameter patterns described below: read once, evaluate
the fallback only for `undefined`, preserve binding order and existing scope
checks, and reuse the current FAST/EDAG operations. A default inside a pattern
does not make the whole parameter optional or reduce function arity. Broader
parameter-scope changes remain separate work. This records approval of that
increment; it does not supply the earlier parameter proposal's missing approval
record.

#### Syntax

- A **parameter default**: a fixed parameter, a name or a pattern, may be
  followed by `= value`, `(a, b = 1) => …` and `({ a } = {}) => …`. A
  parameter without a default may follow one, `(a = 1, b) => …`, and the
  rest parameter may end the list, `(a = 1, ...r) => …`, but takes no
  default itself, which JavaScript does not allow either.
- A **pattern default**: a name or a nested pattern inside a binding
  pattern may be followed by `= value`, `{ a = 1 }`, `{ k: a = 1 }`,
  `[a = 1]` and `{ a: { b } = {} }`, in a `const` and in a parameter, as
  [destructuring](../bindings/destructuring/README.md) takes patterns.

`value` is any value the language reads where a `const` takes its
initializer. Everything else about a target is unchanged: a defaulted name
is a parameter or a `const` under every existing rule.

#### Semantics, by lowering

A default is sugar over a read, a strict comparison and `?:`, all in the
language already, so it adds no rule to the specification beyond the
sentence that says so:

- **The default is taken where the value is `undefined`, and only
  there**, as in JavaScript: a missing argument and an explicit
  `undefined` take it, `null` and every other value do not. A defaulted
  position lowers to a hidden `const` holding the value read, `t`, and the
  name bound to `t === undefined ? value : t`.
- **The default is evaluated only when taken, and at each call.** It is the
  arm of `?:`, which every executor evaluates only when chosen
  ([lazy operators](../operators/lazy/README.md)): `(a = null.x) => a` throws
  only when called without `a`, and `(a = {}) => a` answers a fresh object
  at each call, while `(a = x) => a` answers the one `x` it captured. The
  default is written in the arm itself and never as a hidden `const` of
  the body, which would be evaluated whether or not the arm is chosen, as
  a `const` reached only through a lazy position is. The parameter itself,
  the conditional, *is* such an entry, and so is evaluated at the call
  whether or not the body reads it — `(a, b = null.x) => a === 5 ? b : a`
  fails as `f(6)`, as JavaScript's does, which evaluates every default at
  the call, before the body.
- **`length` stops before the first parameter with a default**, as
  JavaScript's does: `((a, b = 1, c) => 0).length` is `1` and
  `((a = 1, ...r) => 0).length` is `0`. A pattern parameter with a
  default ends the count too, `(({ a } = {}) => 0).length` being `0`,
  while a default *inside* a pattern does not, `(({ a = 1 }) => 0).length`
  being `1`, the pattern one fixed parameter whatever its elements default
  to ([destructuring](../bindings/destructuring/README.md)). So the EDAG function's
  `length` is that count, and every parameter from the first default on is
  read past it: parameter `N` is `['arg', N]` whatever the `length`,
  `undefined` where the caller passed fewer.
  Where the source has a rest parameter of its own, they are parameters
  all the same, and the function's `option` counts them, so its `['rest']`
  is the arguments after them: `(a, b = 1, ...r) => …` is
  `['=>', 1, [], …, 1]`, the fifth element how many parameters stand
  between the `length` and the rest array
  ([nodes](../../fjs/edag/README.md#nodes)). That is all `option` says:
  the default stays the test in the body, so no pass over a function's
  code has a second place to look. The compiler writes one only for a
  function that has both a parameter past its `length` and a rest
  parameter it reads.
  Before that element such a parameter read `rest[k]` and the rest
  parameter bound `rest.slice(n)`; and the first lowering read every
  parameter with a default from the rest array, rest parameter or not,
  which gave a function with a default a rest array in the EDAG it did
  not have in the source, and an array to allocate at each call.

  What that cost was measured with the compiler compiled to Rust and run
  on `fjs/compiler/tokenizer`, the change (`4020f89a`) against its base
  (`ff88ef37`) on one machine. `assert`, written
  `(v, msg = 'assertion failed')`, took 4.25 s of a 304 s run before and
  1.24 s of 306 s after, where Node takes 0.05 s and 0.02 s of 24 s. The
  2.2 s the run spent building rest arrays is gone, and of the compiler's
  own 7050 functions those with a rest parameter fell from 148 to 40. The
  run as a whole did not change measurably: the saving is about 1% of it,
  inside the spread between two runs.

  What a default beside a rest parameter cost was measured on a program
  of its own, no module of the repository having one (at `c306af37`, 20
  arrow functions in the tracked sources do, 19 in proofs and one in
  [the specification's sample](../functions/parameters/sample.f.js)):

  ```js
  const f = (a, b = 1, ...r) => a + b + r.length
  const run = (i, s) => i === 0 ? s : run(i - 1, s + f(i) + f(i, 2, 3, 4))
  export default n => run(n, 0)
  ```

  The compiler makes `run` a loop and keeps both calls of `f`. The
  program was compiled by the lowering that writes the parameter
  (`73d80ae7`) and by its base (`c9627ad1`), and the two were timed in
  turn on one machine, an x86-64 Xeon at 2.30 GHz, five runs each of
  `n` = 10 000 000, which is 20 000 000 calls of `f`:

  | | before | after |
  |---|---|---|
  | Rust output, built with rustc 1.100.1 in release, both in one executable | 5.99–6.09 s | 4.09–4.17 s |
  | JavaScript output, in Node 26.15.0 | 0.35–0.40 s | 0.045–0.050 s |

  Natively a call lost about 95 ns of 300, the element read and the
  second array. In Node the output is now what the source's own `f`
  takes in the same loop, 0.045–0.051 s, where the function the old
  output made and called for the default cost eight times that. For
  scale on the same machine and runs: the same loop calling
  `(a, b = 1) => a + b` takes 2.34–2.36 s natively and
  `(a, ...r) => a + r.length` 3.40–3.49 s, each 0.045–0.056 s in Node.
  The call is not where the rest of the native time goes. A profile of
  the same executable puts 76% of the plain loop in `+` and `-`, which
  take two numbers through `ToPrimitive` and `ToNumeric` before they add
  them, 11% in copying and dropping values, and 7% in the path of a call
  ([direct calls](../../fjs/edag/todo/direct-calls.md)). In the measured
  program `+` and `-` are about 62%, the rest array about 11%, allocated
  where it is empty too, and the read of `.length` about 10%.
- **A default sees the scopes around the function and the parameters
  before it — never the body, never a later parameter.** JavaScript
  evaluates defaults in a scope of the parameters' own, between the
  function's surroundings and its body:
  - A name the default reads from outside the function is a capture, as a
    name the body reads is. The function's frame keeps it, a module
    `const` or a parameter of an enclosing call alike, and the default
    reads the same value at every call: `const h = y => (a = y) => a`.
    `const f = (a = f) => a` reads the function itself, as its body may
    ([functions](../functions/README.md)).
  - A parameter before it is read as the body would read it:
    `(a, b = a) => …`.
  - A later parameter, or the parameter itself, `(a = b, b) => …` and
    `(a = a) => …`, is refused: JavaScript throws `ReferenceError` when
    that default is taken, the name being bound but not yet initialized,
    and an outer `b` must not be read in its place, which would be a
    plausible wrong value. All parameter names are bound before any
    default is resolved, so the read finds the parameter and is refused
    at it, as a read of a later `const` is
    ([constant declarations](../bindings/constants/README.md)). JavaScript
    accepts the read inside a function the default writes,
    `(a = () => b, b) => a()`, which reads `b` once called; it is
    refused here too, as the same read of a later `const` is.
  - A body `const` is out of the default's reach. In JavaScript,
    `const x = 1; ((a = x) => { const x = 2; return [a, x]; })()` is
    `[1, 2]`. The defaults are resolved before the body's names exist, so
    the default's `x` is a capture and the body's `x` a body entry, two
    nodes. Resolved as the body's leading entries, which is the simple
    implementation, the body's `const x` then meets the
    [existing rule](../functions/README.md) that refuses a `const` shadowing
    a name its body has already read from outside (`capture shadowed`) —
    a refusal, not another value. Admitting it needs the parameter scope
    as a scope of its own, which is a follow-up below. The default must
    never be lowered as a source rewrite into the body, where that program
    would compile to `[2, 2]`, and the planned resolution of a body read
    to a later body `const`
    ([body const forward reference](../../fjs/compiler/parser/todo/body-const-forward-reference.md))
    must not reach a default.
- **A pattern default reads once and tests once.** `{ a = 1 }` of a source
  `s` reads `s.a` into a hidden `const`, as the pattern does without a
  default, and binds `a` to the test of it; `[a = 1]` does the same with
  the spread array's element. A property that is absent and one whose value
  is explicitly `undefined` both take the default; `null` and other falsy
  values do not. Defaults are resolved in binding order, so
  `const { a = 1, b = a } = o;` may read the earlier selected `a`. A read
  of the binding itself or a later binding in the pattern,
  `const { a = b, b } = o;`, is refused as a parameter's is, including
  where an outer scope has a binding with that name. A selected default
  remains a required initializer even when its bound name is unused.
- **Captures are unchanged.** Every name a default reads is a capture or
  a parameter by the existing rules; the function's `['=>', length, slots,
  body]` holds them as it holds the body's.

The graph outputs write the lowered form, `(a = 5) => a` as
`($0=undefined)=>$0===undefined?5:$0` or with a hidden `const`, with fresh
names where the source's are gone — the precedent `if` and destructuring
set. The EDAG, the interpreters, the Rust writer and NaNVM see reads,
comparisons and conditionals they already answer; nothing changes below
the compiler. At `0c9ddf8` the compiler accepts these lowered spellings
written by hand and agrees with Node on them: `length`, a missing and a
`null` argument, a captured object's identity, a fresh object per call, an
enclosing call's frame, and the function itself.

#### The limit of 16

A function has at most 16 fixed parameters
([functions](../functions/README.md)). With defaults, the EDAG's `length`
counts fewer parameters than the list holds. The limit is proposed to count
every parameter before the rest, defaulted or not: it is a rule about the
list a reader sees — "wider data reads better as an array or an object" —
and the EDAG function stays well under it either way.

#### Rejected alternatives

- **The parameter kept fixed, `a => a === undefined ? 5 : a`**: `length`
  `1` where JavaScript answers `0`, a plausible wrong value that rule 2 of
  the [principles](../principles/compatibility/README.md) and
  [DESIGN.md §10](../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)
  forbid. `length` is part of the language.
- **A default in the EDAG**, a fifth element of the function node or a
  node of its own: a schema change, two interpreters, the analysis, the
  Rust writer, NaNVM and both serializers, for what `['arg', N]` and
  `?:` give exactly. `['arg', N, D]`, the argument or `D` where it is
  `undefined`, was looked at again once `['arg', N]` read past the
  `length`, with `D` a value that needs no evaluation — a literal, a
  frame slot, an earlier argument, `['self']` — so that the source output
  would write `(a, b = 42)` again. A default that computes, `a + 1` or
  `1/a`, has to stay the conditional either way, evaluated only where
  the argument is `undefined`, so the form would change only how the
  simple ones are spelled. Not taken. It is ambiguous besides:
  `['?:', cond, ['arg', 3, 42], ['arg', 3, 90]]` is one parameter with two
  defaults, which no parameter list spells.
- **The defaults on the function node, `option?: Exps`**: one expression
  for each parameter past the `length`, evaluated at the call before the
  body, the body holding no test. Implemented as far as the node and FAST
  in [#4609](https://github.com/functionalscript/functionalscript/pull/4609)
  and [#4612](https://github.com/functionalscript/functionalscript/pull/4612),
  closed for this. A function's code was then in two places, and every
  pass over it had to cover both: an entry was a scope of its own in the
  analysis, in both interpreters and in sharing; precompute, loop recovery
  and counted evaluation kept a function with an entry as it was; the
  inliner, the Rust writer and the IR refused one with a real default; and
  the conversion to FAST had to write each entry back as a test at the
  body's start. What it bought over a count was the default spelled in the
  output, for a primitive, which changes nothing a call costs.
- **The count on every function with a parameter past its `length`**:
  the parameter list read off the node, and `['arg', N]` bounded by it.
  Without a rest parameter the count changes nothing the function
  computes, so it is written only beside one.
- **The start on the read, `['rest', N]`**: no change to the function
  node, and ambiguous as `['arg', N, D]` is:
  `['?:', cond, ['rest', 5], ['rest', 6]]` is one rest parameter with two
  starts. A rule against it would be a check of the whole body, where a
  number on the node cannot say it.
- **A source rewrite before binding**, the default moved into the body:
  it resolves the default against the body's `const`s and a later
  parameter against the outer scope, both wrong values, above.

#### Implementation shape

1. **Syntax tree.** A target gains an optional default, the `=` token kept
   for errors, in
   [`parser/syntax/types.ts`](../../fjs/compiler/parser/syntax/types.ts).
   The first parameter is read as a value, which
   [`parser/grammar`](../../fjs/compiler/parser/grammar/module.f.js)'s
   `afterValue` explains, so the reader records `name = value` beside the
   node as it records a target, and the fold refuses it in a value, where
   it is an assignment, and reads it in a parameter list or a pattern.
2. **Grammar.** `parameterNames`' fixed target and a pattern's target take
   an optional `= value`. `=` follows a target nowhere else, so the grammar
   stays LL(1), which its proof checks.
3. **Binding.** In [`parser`](../../fjs/compiler/parser/module.f.js)'s
   `functionScope`, the `length` stops at the first default; each
   parameter from it on is bound to its read of `['rest']`, and the
   source's rest parameter to the slice. Every parameter name is bound
   before any default is resolved, so a read of a later one is found and
   refused. A default lowers to the hidden read and the conditional, as
   leading entries of the body; a pattern's to the same test, through the
   `planned` and `lowered` the pattern already goes through.
4. **Proofs.** Parser proofs for the syntax tree and every refusal above;
   EDAG proofs pinning the lowering; the shared corpus against native
   JavaScript for `length`, `undefined` and `null` arguments, a default that
   throws and is not taken, a fresh and a captured object, an enclosing
   call's frame, the function itself, a rest after defaults, and pattern
   defaults in `const` and parameters.

#### Benefits and drawbacks

**Benefits.** A JavaScript convention dozens of authored modules use, with
JavaScript's meaning, `length` included; `website/demo/code` converts
whole, and `assert` loses one of its two refusals; no new node, schema,
interpreter or VM work; one test shared by parameter and pattern defaults.

**Drawbacks.** The outputs no longer spell what the source spelled, as with
`if` and destructuring; a function with a default allocated a rest array at
each call, a cost not optimized before it was measured and removed since,
beside a rest parameter too; and three valid
spellings stay refused — a default reading a later parameter or itself,
inside a function it writes too, and a body `const` shadowing a name a
default reads — each a refusal rather than another value.

### Tasks

- [ ] Language-design approval of the syntax, the lowering, the scope rules,
      the limit and the stage boundary for the earlier parameter proposal,
      recorded here with its link,
      as [DESIGN.md §12](../../doc/DESIGN.md#12-preserve-harmless-javascript-conventions)
      asks.
- [x] Parameter defaults: syntax tree, grammar, binding, proofs, the
      specification's [functions](../functions/README.md) section, and the
      `decl.parameter-default` row of the
      [register](./refused-constructs.md) deleted. The parameters from the
      first default on are *late*, landed in the function's own scope
      before its body, so the existing `const not found` and `capture
      shadowed` refusals are the ones a later parameter, the parameter
      itself and a shadowing body `const` meet.
- [x] Record the language designer's approval of the bounded pattern-default
      increment, with its working-session link above.
- [x] Pattern defaults, in `const` and parameter patterns, over the same
      test: the specification's [destructuring](../bindings/destructuring/README.md)
      section, and the `decl.pattern-default` row deleted.
- [x] Convert `fjs/website/demo/code` to `.f.js`, and rerun the
      [leaf migration](../../todo/fjs-nanvm-integration.md#current-leaf-migration-fixed-point).
- [ ] File the parameter scope as a scope of its own, admitting a body
      `const` that shadows a name a default reads, as a follow-up.

### Related

- [Named and rest parameters](./3120-parameters.md) — the parameter list
  this extends, and the `length` / `arg` / `rest` contract the lowering
  reads through.
- [The function node](../../fjs/edag/README.md#nodes) — its `option`,
  which gives a default beside a rest parameter a parameter of its own,
  where it was an element of the rest array.
- [Destructuring](../bindings/destructuring/README.md) — the patterns whose defaults
  this designs with the parameters', as it asks.
- [Function groups](../design/function-groups.md) and
  [body const forward reference](../../fjs/compiler/parser/todo/body-const-forward-reference.md)
  — the refusals a later parameter and a shadowed capture meet.
- [ECMAScript `FunctionDeclarationInstantiation`](https://tc39.es/ecma262/multipage/ordinary-and-exotic-objects-behaviours.html#sec-functiondeclarationinstantiation)
  — the separate parameter environment and the `undefined` test
  reproduced.
