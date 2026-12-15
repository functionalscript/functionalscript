## The rest array after optional parameters

**Priority:** P3
**Status:** wip — the design decided by the task owner in the
[working session](https://claude.ai/code/session_01Q2nX9rfyUnTcza9YdHDY5j);
the node is in and source lowering writes it; the measurement is left

### Problem

A parameter with a default is an argument past the function's `length`,
read by its index, and its default is a test in the body.
`(a, b = 42) => [a, b]` is

```js
['=>', 1, [], ['[]', [['arg', 0], ['?:', ['===', ['arg', 1], ['undefined']], 42, ['arg', 1]]]]]
```

and the source output writes it `($0,$1=undefined)=>[$0,$1===undefined?42:$1]`
([default parameters](../../../spec/todo/3125-default-parameters.md)).

Beside a rest parameter that is not possible. `['rest']` starts at
`length`, so an optional parameter is not an argument before the array but
an element of it, and the rest parameter the source names is a slice.
`(a, b = 1, ...r) => [a, b, r]` is, at `c306af37`,

```js
const $0 = ['rest']
const $1 = ['.', $0, 0]
['=>', 1, [], ['[]', [['arg', 0], ['?:', ['===', $1, ['undefined']], 1, $1], ['.', $0, 'slice', ['|()', [1]]]]]]
```

and the source output writes it

```js
($0,...$1)=>[$0,(()=>{const $2=$1[0];return $2===undefined?1:$2;})(),$1.slice(1)]
```

At each call that is two arrays where JavaScript builds one, an element
read for each optional parameter, and in the output a function made and
called for each default. The form comes from
[source lowering](../../js/ast/sugar/module.f.js), which has no other way
to say where the rest starts: the node has one number, and it is the
function's `length`.

**Nothing in this repository pays it.** At `c306af37`, 20 arrow functions
in the tracked `.f.js`, `.mjs` and `.js` sources have a default before a
rest parameter, counted by a text scan of the arrow parameter lists that
end in a rest parameter: 19 are in proofs of the compiler and of source
lowering, one is
[the specification's sample](../../../spec/functions/parameters/sample.f.js),
and none is in a module. The cost is a compiled program's that writes such
a function.

### Proposal

A function says how many parameters it has between its `length` and its
rest array:

```ts
export type Function = readonly ['=>', length: number, frame: Exps, body: Exp, option?: number]
export type GroupMember = readonly [length: number, body: Exp, option?: number]
```

| source | proposed node | proposed output |
|---|---|---|
| `(a, b = 1, ...r) => [a, b, r]` | `['=>', 1, [], ['[]', [['arg', 0], ['?:', ['===', ['arg', 1], ['undefined']], 1, ['arg', 1]], ['rest']]], 1]` | `($0,$1=undefined,...$2)=>[$0,$1===undefined?1:$1,$2]` |
| `(a, b, c = 2, ...r) => [c, r]` | `['=>', 2, [], ['[]', [['?:', ['===', ['arg', 2], ['undefined']], 2, ['arg', 2]], ['rest']]], 1]` | `($0,$1,$2=undefined,...$3)=>[$2===undefined?2:$2,$3]` |
| `(a, ...r) => [a, r]` | `['=>', 1, [], ['[]', [['arg', 0], ['rest']]]]`, as today | `($0,...$1)=>[$0,$1]` |
| `(a, b = 42) => [a, b]` | the node above, as today | `($0,$1=undefined)=>[$0,$1===undefined?42:$1]` |

1. **`['rest']` is the arguments from `length + option` on.** That is all
   `option` means. A default stays code of the body, the test it is today,
   evaluated where it is today; `['arg', N]` reads argument `N` as it
   does; `length` is the function's `length` property.
2. **`option` is written only where it changes what the function
   computes**: the function has parameters after its `length`, and it
   reads `['rest']`. A function with no rest parameter has none, and its
   optional parameters are the arguments past its `length` they are
   today. A function with a rest parameter and no default has none
   either.
3. **No `0`.** `option` is a positive integer, and a function without one
   is the four elements it is today, a group member the two, so every
   graph written before this stays valid and means what it meant.
4. **The limit counts it.** `length + option` is at most 16, the limit on
   the parameters before the rest
   ([the limit of 16](../../../spec/todo/3125-default-parameters.md#the-limit-of-16)).

The details these leave open, proposed here:

- **Rule 2 is checked.** An `option` on a function that reads no
  `['rest']` would say where a rest array nobody reads starts, a second
  spelling of the function without it, so `checked` refuses it as the
  analysis refuses a `0`. A pass that removes a body's only read of
  `['rest']` removes the `option` with it. This was first proposed the
  other way, the rule one of the compiler alone, and decided in review of
  the node's pull request.
- **No bound on `['arg', N]`.** In a function with a rest array an
  `['arg', N]` at or past `length + option` reads element
  `N - length - option` of the array, as one past `length` does today.

#### The representations around it

- **Analysis** ([`../analysis`](../analysis/module.f.js)): the check of
  rules 3 and 4, beside the one on `length`, and of rule 2 in `checked`,
  which knows the scope every `['rest']` stands in. No column: the body is
  the one place a function's code is.
- **Evaluation** ([`../host/operations`](../host/operations/module.f.js),
  [`../host/call`](../host/call/module.f.js)): the fixed arguments of a
  call are `length + option` of them, and the rest the ones after.
- **FAST** ([`../../js/ast/types.ts`](../../js/ast/types.ts)): a function
  already has `parameters` and the `length` that counts the first of
  them. The sentence that a function with a `rest` counts every parameter
  goes: its rest starts after its parameters, the optional ones included.
  [`../from_fast`](../from_fast/module.f.js) writes
  `parameters.length - length` as `option` where the function has a rest
  and the two differ, and [`../to_fast`](../to_fast/module.f.js) gives a
  function that reads `['rest']` `length + option` parameters.
- **Source lowering** ([`../../js/ast/sugar`](../../js/ast/sugar/module.f.js)):
  a parameter from the first default on is a parameter beside a rest
  parameter too, with the test it has without one. The element read and
  `rest.slice(n)` go.
- **Source output**: the serializer already writes a parameter past
  `length` as `=undefined` and the rest after the parameters.
- **Rust** ([`../../rust/serializer`](../../rust/serializer/module.f.js)):
  `Any::rest(_args, parameters.length)` where it passes `length` now. The
  VM takes the start already.
- **Everything else** — precompute, the inliners, loop recovery, sharing —
  needs no logic: a default is the generic code it was. What a pass that
  rebuilds a function node owes is the element itself, and the type
  system does not ask for it: a node rebuilt as four elements is a valid
  function with its rest array moved. `arrow` and `member` in
  [`../module.f.js`](../module.f.js) build a function and a group member
  of their parts, with the `option` or without the place, and every
  rebuild goes through them.

### Rejected alternatives

- **The defaults on the node, `option?: Exps`**: one expression for each
  optional parameter, evaluated at the call before the body, the body
  holding no test. Implemented as far as the node and FAST in
  [#4609](https://github.com/functionalscript/functionalscript/pull/4609)
  and
  [#4612](https://github.com/functionalscript/functionalscript/pull/4612),
  closed for this. A function's code was then in two places, and every
  pass over it had to cover both: an entry was a scope of its own in the
  analysis, in both interpreters and in sharing; precompute, loop recovery
  and counted evaluation kept a function with an entry as it was; the
  inliner, the Rust writer and the IR refused one with a real default; and
  `to_fast` had to write each entry back as a test at the body's start.
  What it bought over a count was the default spelled in the output, for a
  primitive, and no `,` around a default nothing reads, neither of which
  changes what a call costs.
- **The count on every function with optional parameters**: the parameter
  list read off the node, `['arg', N]` bounded by it, and `argumentsRead`
  in the analysis deleted. Without a rest parameter the count changes
  nothing the function computes, so it is not written there.
- **The start on the read, `['rest', N]`**: no change to the function
  node, and ambiguous:

  ```js
  ['?:', cond, ['rest', 5], ['rest', 6]]
  ```

  is one rest parameter with two starts, which no parameter list spells.
  A rule against it would be a check of the whole body, where a number on
  the node cannot say it.
- **The default on the read, `['arg', N, D]`**: ambiguous the same way,
  `['?:', cond, ['arg', 3, 42], ['arg', 3, 90]]`, and evaluated where it
  is read rather than at the call.

### Benefits and drawbacks

**Benefits.** A function with a default beside a rest parameter builds one
array at a call, as JavaScript does, with no element read and no slice;
its output is the parameter list the source had, with no function made
for a default; and the inliner meets an ordinary parameter. The change is
one number: a default is still code every pass already handles.

**Drawbacks.** Where the rest starts is two fields of the node, and every
reader of it adds them: the evaluator, `to_fast`, the writers. A function
node has a fifth element and a group member a third, which a reader that
takes them apart has to allow. The output still writes `b = undefined`
and a test where the source wrote `b = 1`. And no function in this
repository gains by it.

**No speed is expected for the compiler itself**, which has no such
function. What a call of one costs before and after is to be measured.

### Tasks

- [x] The node: `Function` and `GroupMember` in
      [`../types.ts`](../types.ts), each the two closed tuples the
      schema checks, the analysis's check,
      the fixed arguments of a call in `host/call` and both interpreters,
      function values and their text, and `from_fast` and `to_fast`
      between the node and FAST's `length`, with the Rust writer's start.
- [x] Source lowering writes a parameter for a default beside a rest
      parameter; the element read and `rest.slice(n)` are gone. One
      generated file changed, the Rust of
      [the specification's sample](../../../spec/functions/parameters/sample.f.js),
      whose rest array now starts at `2`. A rest parameter nothing reads
      is none, as before, and its function then has no `option`: the
      defaults are the arguments past the `length` they are without one.
- [ ] Measure a call of a function with a default beside a rest
      parameter, before and after, each pinned to its commit.

### Related

- [Default parameters](../../../spec/todo/3125-default-parameters.md),
  the language feature this is the graph's side of.
- [Parameters](../../../spec/todo/3120-parameters.md).
