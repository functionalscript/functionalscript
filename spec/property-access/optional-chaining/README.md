# Optional Chaining

```js
const o = { a: { b: 1 }, f: (...x) => x };
const n = null;
export default [o?.a.b, n?.a.b, o.f?.(2), n?.(3), (o?.a).b];
```

An optional chain is JavaScript's:

| Source | Reads or calls as |
|--------|-------------------|
| `v?.k` | `v.k` |
| `v?.[k]` | `v[k]` |
| `v?.(…)` | `v(…)` |

The key is the same constant either access takes
([property access](../README.md)). The difference is when `v` is `null` or
`undefined`: then the whole chain is `undefined`, and nothing after the `?.` is
evaluated: not the key, not the arguments, and not the steps written after it.

```js
n?.a.b       // undefined under a nullish n, where n.a.b throws
n?.f(g())    // never calls g
```

## Where a Chain Ends

The steps after a `?.` are the chain's own until a parenthesis ends it:

```js
(n?.a).b     // reads b of undefined, and throws
```

That is the one thing a group is observable through
([grouping](../../operators/grouping/README.md)). The value is JavaScript's in
every spelling:

| Spellings | Programs |
|-----------|----------|
| `a?.b.c` and `(a?.b).c` | two programs |
| `a?.b?.(c)` and `(a?.b)?.(c)` | one program: a region closed before a guard is unobservable |

## Calls Keep Their Receiver

A call keeps its receiver through a `?.` as it keeps it through a `.`:

```js
a?.b(c)      // calls b with a as this
a.b?.(c)     // calls b with a as this
(a?.b)(c)    // keeps it too, as (a.b)(c) does
```

So a built-in member function is called through either.

## Keys

The key is judged as an access's is
([built-in names](../built-in-names/README.md)):

| Source | Result |
|--------|--------|
| `a?.at` | refused: a prototype name as a read |
| `a?.at(0)` | allowed: a prototype name as a call |
| `a?.push(1)` | refused at its key: a member function a module may not call |
| `a?.length` | read from any value |
| `a?.[Number(i)]` | the conversion, as after `.` ([computed keys](../computed-keys/README.md)), established only where the guard lets the chain go on |

## A Digit After `?.`

A `?.` directly before a decimal digit is the token `?.` here, as the tokenizer
reads it: `a?.5:1` is refused at the `5`. It will be the conditional it is in
JavaScript when `.5` is a number.

## Outputs

The graph is the EDAG's chains, where every spelling has one shape and the host
engine agrees with it:

| Source | EDAG |
|--------|------|
| `a?.b` | `['?.', a, 'b']` |
| `a?.b.c` | `['?.', a, 'b', ['\|.', 'c']]`: the steps after it are the node's continuation |
| `(a?.b).c` | `['.', ['?.', a, 'b'], 'c']`: a group is an access over the node |
| `a.b?.(c)` | `['.', a, 'b', ['\|?.()', [c]]]`: the access's own step |
| `a?.(c)` | `['?.()', a, [c]]`: the call node |

The graph outputs write them:

- **FunctionalScript**: as above, with a group where the region closed;
- **EDAG**: as the nodes;
- **Rust**: as the method chain `nanvm-lib` runs.

Value outputs evaluate the chain and serialize its selected result.

## Examples

```js
const o = { a: { b: 1 }, f: (...x) => x };
export default (...a) => {
    const v = [o, null][Number(a[0])];
    return [v?.a.b, v?.f(2), v?.f?.(3)];
};
```

Called with `0` it returns `[1, [2], [3]]`; called with `1`, `[undefined, undefined, undefined]`.

## Reference

- ECMA-262: [Optional chains](https://tc39.es/ecma262/#sec-optional-chains)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining>
