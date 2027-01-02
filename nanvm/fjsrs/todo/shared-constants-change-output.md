## Native `compile` numbers nodes differently from Node

**Priority:** P2
**Status:** open

### Problem

[`fjsrs compile`](../README.md) and `fjs compile` on Node write different
bytes for some inputs, in the formats that show a graph's sharing: EDAG and
Rust. JSON and FunctionalScript output were the same on every input tried.

The smallest input found, `a.f.js`:

```js
export const assert = (v, msg = 'assertion failed') => {
    if (!v) { throw msg }
    return undefined
}
```

`compile a.f.js a.edag.data.js` on Node:

```js
const $0=["arg",1];const $1=["?:",["===",$0,["undefined"]],"assertion failed",$0];export default ["{}",[[":","assert",["=>",1,[],[",",[$1,["?:",["!",["arg",0]],["throw",$1],["undefined"]]]]]]]];
```

and natively:

```js
const $0=["arg",1];const $1=["undefined"];const $2=["?:",["===",$0,$1],"assertion failed",$0];export default ["{}",[[":","assert",["=>",1,[],[",",[$2,["?:",["!",["arg",0]],["throw",$2],$1]]]]]]];
```

The two `['undefined']` nodes are two arrays on Node and one natively.
Sharing is by node identity, so the native graph has one node fewer, and
every number after it moves: in Rust output the function is `fjs_10` on
Node and `fjs_9` natively. Both programs mean the same.

### What is not known

Where the two arrays become one. The likely cause is a constant array the
compiler's own source builds in two places, or in a function called twice:
the Rust writer declares one `static` for each constant value, so natively
both are the same array, and on Node each evaluation is a new one. Whether
a constant container may be shared that way is part of
[value identity](../../../spec/todo/value-identity.md).

### Proposal

- Find the two arrays in the compiler's source and confirm the cause.
- Decide which side is right. If a constant container keeps a fresh
  identity for each evaluation, the Rust writer may not make it one
  `static`. If it may be shared, the compiler's output must not depend on
  the identity of a constant it built, and the fix is in the compiler.

### Tasks

- [ ] Find where the compiler builds the two `['undefined']` nodes.
- [ ] Decide the identity of a constant container, and fix the side that
      is wrong.
- [ ] Compare native and Node output of the compiler compiling itself,
      byte for byte, in CI or a test.

### Related

- [value identity](../../../spec/todo/value-identity.md).
- [static constants](../../lib/todo/static-constants.md).
