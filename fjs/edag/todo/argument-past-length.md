## A parameter with a default reads its argument, not a rest array

**Priority:** P2
**Status:** wip

### Problem

`['arg', N]` reached only the first `length` arguments of a call, and a
parameter with a default is none of them: `length` stops before the first
default, as JavaScript's does. So every parameter from the first default on
was read from `['rest']`, the `k`-th as `rest[k]`
([default parameters](../../../spec/todo/3125-default-parameters.md)), and
`['rest']` is a fresh array at each call. A function written with a default
allocated an array per call to read one argument.

```js
export const assert = (v, msg = 'assertion failed') => { … }
```

```js
['=>', 1, [], … ['.', ['rest'], 0] …]
```

The default-parameter design recorded the allocation as "a cost not
optimized before it is measured". It is measured now. At `3f38c811`, the
compiler compiled to Rust and run on `fjs/compiler/tokenizer` spends 2.7 s
of its 176.5 s in [`assert`](../../asserts/module.f.js), where Node spends
0.02 s of 16 s in the same function: 133 times slower, against 10 to 20
times for the functions around it. Of the 2.7 s, 36% builds the rest array,
16% reads its element `0`, and 13% drops and frees it.

### Direction

1. **`['arg', N]` is argument `N` of the invocation, whatever the
   function's `length`**, and `undefined` where the call passed fewer.
   `length` keeps its other two meanings, the function's `length` property
   and where `['rest']` starts. A parameter from the first default on is
   then `['arg', N]`, and its default the conditional it already is:

   ```js
   ['=>', 1, [], … ['arg', 1] …]
   ```

   A function whose source has a rest parameter after a default keeps
   the `rest[k]` lowering: it needs the rest array anyway.

   Done. The source output writes such a parameter as `$1=undefined`,
   which keeps the `length` and reads back as the same argument; the
   default's own test stays in the body, `$1===undefined?42:$1`.
2. **`['arg', N, D]` is not taken.** It would be the argument, or `D`
   where it is `undefined`, with `D` a value that needs no evaluation — a
   literal, a frame slot, an earlier argument, `['self']` — so that the
   source output writes `(a, b = 42)` again. A default that computes,
   `a + 1` or `1/a`, has to stay the conditional over `['arg', N]`
   either way, evaluated only when the argument is `undefined`; the
   conditional already covers every default, and a second form would
   change only how the simple ones are spelled. Decided not needed.

### Tasks

- [x] `['arg', N]` past `length`: the analysis, the interpreter, both
      directions of the FAST conversion, the Rust and source outputs, and
      the lowering of a parameter with a default.
- [ ] Measure `assert` again, natively and under Node.

### Related

- [Default parameters](../../../spec/todo/3125-default-parameters.md) — the
  lowering this replaces, and its `length` rule, which stays.
- [A function that creates no value should allocate nothing](../../../nanvm/lib/todo/allocation-free-calls.md).
