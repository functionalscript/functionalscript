# Property Access

```js
const cfg = { ports: [80, 443] };
export default [cfg.ports[0], cfg["ports"].length];
```

A property access reads an **own property** of a value:

- a member of an object;
- an element or the `length` of an array;
- a code unit or the `length` of a string;
- the `length` of a function.

## Any Value Takes One

Any value takes an access: a reference, a group, an access, a call, or a value
written out of any [type](../values/README.md), such as `null`, `undefined`, a
boolean, a number, a `bigint`, a string, an array or an object.

| Expression | Result |
|------------|--------|
| a property the value owns | its value |
| a property the value does not own | `undefined` |
| `true.x`, `true.length` | `undefined`: a boolean owns nothing |
| any property of `null` or `undefined` | an error, as JavaScript throws |

## A Number as the Base

A numeric literal takes an access like anything else. It is written with a space,
since `1.x` is one number and a stray word, while a `bigint`'s `n` ends its
literal, so `1n.x` needs none:

```js
1 .x      // undefined
1n.x      // undefined
```

The sign binds looser, as it does in JavaScript:

```js
-1 .x     // -(1 .x)
-1n.x     // -(1n.x), which is NaN
```

`const n = 1;` followed by `n.x` is `undefined` in both languages.

## Trivia

Trivia, a line break included, may stand on either side of the `.` or the `[`
and inside the brackets, as between any two tokens
([trivia](../lexical/whitespace/README.md)). Each of these is `a.b`, as
JavaScript reads it:

```js
a . b
a./* c */b
a
    .b
```

## Keys

- A key written in the source, `a.k`, `a["k"]` or `a[0]`, is a
  [constant key](constant-keys/README.md).
- A key computed at run time is `a[Number(i)]` or `a[+i]`, a
  [computed key](computed-keys/README.md). A key of any type is read with the
  [`entry` helper](entries/README.md).
- A member function the language admits, such as `toString` or `at`, is called
  as JavaScript calls it ([built-in names](built-in-names/README.md),
  [member functions](../built-ins/member-functions/README.md)).

## Pages

- [Constant Keys](./constant-keys/README.md)
- [Computed Keys](./computed-keys/README.md)
- [Built-in Names: Reads and Calls](./built-in-names/README.md)
- [Optional Chaining](./optional-chaining/README.md)
- [Reading an Entry at Run Time](./entries/README.md)

## Examples

```js
const cfg = { ports: [80, 443] };
export default (...a) => [cfg.ports[Number(a[0])], cfg["ports"].length];
```

Called with `0` it returns `[80, 2]`; called with `1`, `[443, 2]`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors>
