## Optional parameters on the function node

**Priority:** P3
**Status:** open — the node's shape and its three rules decided by the task
owner in the
[working session](https://claude.ai/code/session_01Q2nX9rfyUnTcza9YdHDY5j);
the node, its analysis and both interpreters are implemented, and nothing
writes one yet

### Problem

A parameter with a default has no place in a function node. The node says
how many parameters the function's `length` counts, and everything about
the others is spread through the body: that they exist, how many they are,
and what each one defaults to. `(a, b = 42) => [a, b]` is

```js
['=>', 1, [], ['[]', [['arg', 0], ['?:', ['===', ['arg', 1], ['undefined']], 42, ['arg', 1]]]]]
```

and the source output writes it back as
`($0,$1=undefined)=>[$0,$1===undefined?42:$1]`
([default parameters](../../../spec/todo/3125-default-parameters.md)). The
semantics are JavaScript's. What the form costs is everything that wants
the signature:

- **The parameter count is a walk of the body.** `argumentsRead` in
  [`../analysis`](../analysis/module.f.js) finds the largest `['arg', N]`
  a function's body holds, and [`../to_fast`](../to_fast/module.f.js)
  takes the parameter list from it. A parameter no read reaches is not in
  the answer: `(a, b = 1, c) => a` is written `($0,$1=undefined)=>…`, its
  third parameter gone.
- **A default nothing reads is kept by a sequence.** JavaScript evaluates
  a default at the call whether or not the body reads the parameter, so
  the body holds the test in a `,` in front of its value,
  `[',', [['?:', …, 1, ['arg', 1]], ['arg', 0]]]` for the function above,
  and the source output a hidden `const` for it.
- **The outputs cannot spell a default.** The source output writes
  `$1=undefined` and a conditional where the source wrote `b = 42`, and
  every reader of a compiled function, a person or a later pass, has to
  recognize the conditional to know there was one.
- **Beside a rest parameter, a default is an element of the rest array.**
  `['rest']` starts at `length`, so `(a, b = 1, ...r) => [a, b, r]` reads
  `b` as `rest[0]` and binds `r` to `rest.slice(1)`: two arrays at each
  call where JavaScript builds one, and the output
  `($0,...$1)=>[$0,(()=>{const $2=$1[0];return $2===undefined?1:$2;})(),$1.slice(1)]`.
- **Any argument is readable.** Since the signature is not on the node,
  the analysis can only bound an `['arg', N]` by the limit on a `length`,
  16, and a read of an argument the function has no parameter for is
  valid.

### Proposal

The optional parameters go on the node, as the defaults they have:

```ts
export type Function = readonly ['=>', length: number, frame: Exps, body: Exp, option?: Exps]
export type GroupMember = readonly [length: number, body: Exp, option?: Exps]
```

A function has `length` parameters, then one for each entry of `option`,
then the rest. `option[k]` is the default of parameter `length + k`.

| source | proposed node |
|---|---|
| `(a, b = 42) => [a, b]` | `['=>', 1, [], ['[]', [['arg', 0], ['arg', 1]]], [42]]` |
| `(a, b = 1, ...r) => [a, b, r]` | `['=>', 1, [], ['[]', [['arg', 0], ['arg', 1], ['rest']]], [1]]` |
| `(a, b = 1, c) => [a, b, c]` | `['=>', 1, [], ['[]', [['arg', 0], ['arg', 1], ['arg', 2]]], [1, ['undefined']]]` |
| `(a, b = null.x) => a` | `['=>', 1, [], ['arg', 0], [['.', null, 'x']]]` |
| `a => (b, c = 1/a) => [a, b, c]`, the inner one | `['=>', 1, [['arg', 0]], ['[]', [['frame', 0], ['arg', 0], ['arg', 1]]], [['/', 1, ['frame', 0]]]]` |

1. **A default follows JavaScript's rules: it is evaluated at each call,
   and only where its argument is `undefined`.** At a call, before the
   body and in order, parameter `length + k` is its argument where that is
   not `undefined`, and the value of `option[k]`, evaluated then,
   where it is — a missing argument and an explicit `undefined` alike,
   `null` not. This happens whether or not the body reads the parameter,
   and a failure of an entry is the call's: `(a, b = null.x) => a` throws
   as `f(6)`.

   An entry is an expression of the invocation's scope, as the body is, so
   what a compiler already does to such an expression it does to an entry:
   one that reads nothing of the invocation and cannot fail may be
   computed once, to a constant or a slot
   ([precompute](./precompute-closed-nodes.md)), where
   [value identity](../../../spec/todo/value-identity.md) lets its value
   be shared. `42`, `['frame', 0]` and `['self']` are then one test at a
   call and nothing else. What can fail, or reads an argument, stays
   where it is.
2. **`['arg', N]` reads parameter `N`, the default already taken**, and is
   valid for `N < length + option.length` only. The body holds no test.
3. **`['rest']` starts after `option`**, at argument
   `length + option.length`, to match JavaScript's behaviour and its cost:
   one array at a call, of the arguments the rest parameter names.
   `length` then has one meaning, the function's `length` property.

The details these leave open, proposed here:

- **A parameter after the first default that has none of its own** takes
  the entry `['undefined']`, `c` in `(a, b = 1, c)`. An `undefined`
  argument defaults to `undefined`, so the list has no hole and no second
  kind of entry.
- **An entry reads the parameters before it and nothing later.** In
  `option[k]` an `['arg', M]` is valid for `M < length + k`, and a
  `['rest']` is not valid: JavaScript has neither bound yet. `['frame', N]`
  and `['self']` read as they do in the body, and so does a function the
  entry makes, whose slots are evaluated in the entry's scope and are
  under its bound.
- **An entry is a scope of its own.** A node an entry and the body both
  reach is a node of each, evaluated once for each, and two entries share
  none either. JavaScript gives the parameters a scope the body's
  declarations are not in, FAST and the outputs have no `const` a default
  and the body could both read, and an interpreter evaluates an entry as
  an invocation of its own over the parameters before it. The
  [analysis](../analysis/README.md) says which entry a node belongs to in
  its `option` column, beside `scope` and `member`.
- **No empty `option`.** A function with no optional parameter is the four
  elements it is today, and a group member the two; `[]` in the fifth
  place is refused, so one function has one spelling and every graph
  written before this stays valid.
- **The limit counts them.** `length + option.length` is at most 16, the
  limit on the parameters before the rest
  ([the limit of 16](../../../spec/todo/3125-default-parameters.md#the-limit-of-16)).
- **A pattern stays in the body.** `({ a } = {}) => a` has the entry
  `['{}', []]`, and its body reads `a` from `['arg', 0]` as a pattern
  without a default does.

#### The representations around it

- **FAST** ([`../../js/ast/types.ts`](../../js/ast/types.ts)): a function
  takes `defaults`, one `Value` for each parameter past its `length`, in
  place of the optional `length` it had, which is
  `parameters.length - defaults.length`; its `rest` is the arguments
  after every parameter. Done.

  FAST has two sides, and a default is general on one only. Between the
  source lowering and graph construction a default is any `Value`, and
  [`../from_fast`](../from_fast/module.f.js) is its one reader. On the way
  out [`../to_fast`](../to_fast/module.f.js) is the one producer, and
  everything after it — the inliner, preparation, the source and Rust
  writers, the IR — walks a function's body and nothing else of its
  invocation. So `to_fast` writes an entry as a test at the entry of the
  body, where the conditional is today, and those passes need nothing
  new; each refuses a default other than `undefined` rather than read the
  parameter as its argument alone.
- **Source output**: first the test at the entry, as today,
  `($0,$1=undefined)=>…`. Then the default where it was written, for an
  entry that is a primitive: `to_fast` keeps it as the parameter's
  default, a prepared function's defaults are primitives, and the output
  is `($0,$1=42)=>[$0,$1]` and `($0,$1=1,...$2)=>[$0,$1,$2]`. Any other
  entry stays a test: an expression in a parameter list would have every
  pass over a function walk its defaults as it walks its body. The first
  default is always written with its `=`, which is what ends the
  `length`, `$1=undefined` included; a later `undefined` is written
  bare, `($0,$1=1,$2)=>…`.
- **Rust**: the test and the entry at the function's entry, where the body
  conditional is today, and `Any::rest(_args, length + option.length)`,
  which takes its start already. The VM needs nothing new. A primitive
  default kept by `to_fast` is a test against a literal there.
- **Inlining** ([`../../js/ast/prepare/inline`](../../js/ast/prepare/inline/module.f.js),
  `inline` in [`../../ir/from_fast`](../../ir/from_fast/module.f.js)): a
  call that leaves an optional argument out takes the entry with no test;
  one that passes a value which may be `undefined` takes
  `x === undefined ? D : x`, written at the call that is inlined; the
  entries are placed before the body, in order, each reading the
  parameters before it.
- **Loop recovery** ([`../loop`](../loop/module.f.js)): a function that
  reads an argument other than its first keeps its recursion today, and
  one with an `option` keeps it too until a round that leaves an argument
  out is designed.

### Rejected alternatives

- **The default on the read, `['arg', N, D]`**: the argument, or `D` where
  it is `undefined`. It is ambiguous, and a signature comes back out of it
  only by walking the body:

  ```js
  ['?:', cond, ['arg', 3, 42], ['arg', 3, 90]]
  ```

  is one parameter with two defaults, which no parameter list spells. The
  default is also evaluated where it is read rather than at the call: a
  body that never reads the parameter never evaluates it, where
  JavaScript does, and a read in a lazy position evaluates it on that
  path only. A writer would have to prove every read of one argument
  agrees before printing `d = 42`, the walk `argumentsRead` is today for
  the count alone.
- **The conditional in the body**, the form implemented now: right in what
  it computes, and the Problem above in what it costs.
- **`option` inside `length`, or `['rest']` left at `length`**: either
  keeps the two-array call beside a rest parameter, and the second gives
  `length` two meanings again, the property and where the rest starts.
- **A hole or a `null` for a parameter with no default**: a second kind of
  entry for what `['undefined']` already says.

### Benefits and drawbacks

**Benefits.** The signature is data on the node: the parameter count is
`length + option.length`, with no walk; an argument read is bounded by it;
the outputs write defaults as the source did; the test of a default
nothing reads needs no `,`; and a function with a default and a rest
parameter builds one array at a call. One mechanism serves every default,
the constant ones and the ones that compute.

**Drawbacks.** A function's code is in two places, the body and the
entries, and every pass over a function's own nodes has to cover both:
the schema, the analysis and its scopes, the two interpreters and
[`../host/call`](../host/call/module.f.js), function values and their
text, both FAST conversions, source lowering, loop recovery, the two
inliners, and the Rust, IR and source writers. A fifth element is a
second way to be evaluated at a call, where the body was the only one.

**No speed is expected of it.** With the compiler compiled to Rust and
run on `fjs/compiler/tokenizer` at `4020f89a`, `assert`, written
`(v, msg = 'assertion failed')`, takes 0.80 s of a 306 s run
([default parameters](../../../spec/todo/3125-default-parameters.md)),
and the test at each call stays. The one case that gets cheaper is a
default beside a rest parameter, which is to be measured rather than
assumed.

### Tasks

Each a pull request, in this order; a consumer that cannot yet take an
`option` refuses the function rather than drop the entries
([DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)).

- [x] The node: `Function` and `GroupMember` in
      [`../types.ts`](../types.ts), the schema, the analysis of an entry —
      its scope, the reads it may hold, the limit — `host/call` and both
      interpreters taking the entries at a call, `['rest']` after them,
      and function values. What cannot take one yet refuses it or leaves
      it alone: `to_fast` refuses a graph holding an `option`, so such a
      function has no text and no output; `precompute` leaves the function
      as it is, its closed nodes unevaluated and two slots of one value
      two; loop recovery keeps its recursion; and a counted evaluation
      bounds a call of one without counting its steps, as it does a group
      member's.
- [x] FAST: `defaults` in place of `length`, every default `undefined`
      as the lowering and `to_fast` write them today, and every reader
      refusing any other.
- [ ] `from_fast` writes a function's defaults to its `option`, and
      `to_fast` an entry as a test at the entry of the body, with the
      rest array after the parameters: a function with an `option` then
      has a text and an output.
- [ ] Precompute over the entries: a closed entry computed once, and a
      function with an `option` capturing each value once, which the
      writers require of every function.
- [ ] Source lowering in [`../../js/ast/sugar`](../../js/ast/sugar/module.f.js)
      writes `defaults` for every function, beside a rest parameter too;
      the body conditional, the `,` that kept it, `rest[k]` and
      `rest.slice(n)` go, and the generated files are written again.
- [ ] The bound: `['arg', N]` below `length + option.length`,
      `argumentsRead` deleted, and [the README](../README.md),
      [parameters](../../../spec/todo/3120-parameters.md) and
      [default parameters](../../../spec/todo/3125-default-parameters.md)
      corrected to the node.
- [ ] The outputs spell a default that is a primitive: `to_fast` keeps
      it, the source output writes `$1=42`, and the inliner, the Rust
      writer and the IR take it.
- [ ] Measure a function with a default beside a rest parameter, before
      and after, pinned to the two commits.

### Related

- [Default parameters](../../../spec/todo/3125-default-parameters.md) —
  the language feature and its JavaScript rules, which this changes the
  representation of and nothing else.
- [Named and rest parameters](../../../spec/todo/3120-parameters.md) — the
  `length` / `arg` / `rest` contract this extends.
- [Precompute closed nodes](./precompute-closed-nodes.md) and
  [value identity](../../../spec/todo/value-identity.md) — what lets a
  default that cannot fail be computed once.
- [The README](../README.md) — the node table and the argument contract
  this rewrites.
