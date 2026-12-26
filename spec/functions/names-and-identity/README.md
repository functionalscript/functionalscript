# Names and Identity

```js
const hello = () => 0;
const o = { make: () => 0 };
export default [hello === hello, hello === o.make];
```

## A Function Carries No Name

An ordinary function's EDAG is `['=>', length, slots, body]`, name-erased. So the
function is the same node, `['=>', 0, [], 0]`, wherever it is written, whatever
JavaScript would name it:

| Written as | JavaScript's name |
|------------|-------------------|
| `{ make: () => 0 }.make` | `make` |
| `const hello = () => 0` | `hello` |
| `export default () => 0` | `default` |

No program observes the difference. `name` is not an enumerable own property, so
`entry(f, 'name')` is `undefined` and `hasEntry(f, 'name')` is `false`
([reading an entry at run time](../../property-access/entries/README.md)).

The name a JavaScript engine gives a function it loads from the written output is
the writer's spelling, not a result of the program
([principles](../../principles/compatibility/README.md)).

Empty and rest-only parameter lists both have `length === 0`.

## A Binding Has a Stable Identity

- With `const f = () => 1`, `f === f` is true.
- Members of a recursive group have the identity of the group and their member
  index ([function groups](../../bindings/constants/README.md#function-groups)).
- Reading a sibling inside a member gives the same function that a caller reads
  through the sibling's declaration.

## Equal Content May Compare Either Way

For two separately written functions of equal content, the result of
`(() => 1) === (() => 1)` may differ across executors. A compiler may use the same
function for equivalent code and captures. Programs that need two distinguishable
functions can give them different content.

## Examples

```js
const hello = () => 0;
const o = { make: () => 0 };
export default (...a) => [hello === hello, hello === o.make, [hello, o.make][Number(a[0])] === hello];
```

In JavaScript, called with `0` it returns `[true, false, true]`; called with `1`, `[true, false, false]`.
The second element compares two separately written functions of equal content, so an executor that shares equivalent functions may answer `true` there.

## Reference

- ECMA-262: [Function objects](https://tc39.es/ecma262/#sec-function-objects)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/name>
