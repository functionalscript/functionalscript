# Number Conversion

```js
export default (...a) => [Number(a[0]), Number("0x10"), Number(1n)];
```

`Number(exp)` converts its operand to a number, exactly as JavaScript's `Number`
does when called.

## Results

| Operand | Result | Example |
|---------|--------|---------|
| a number | itself | |
| a string | read as a numeric literal, the whitespace around it ignored | see below |
| `null` | `0` | |
| `undefined` | `NaN` | |
| a boolean | `1` or `0` | `Number(true)` is `1` |
| a `bigint` | the nearest number, rounded as JavaScript rounds it | `Number(1n)` is `1`, `Number(2n ** 64n)` is `18446744073709552000` |
| an array | its elements joined, then read | `Number([7])` is `7`, `Number([1, 2])` is `NaN` |
| an object | through its own `valueOf` or `toString`, else `"[object Object]"` | `Number({})` is `NaN` |
| a function | its text, which is no number | |
| nothing: `Number()` | `0` | |

Strings:

| Expression | Result |
|------------|--------|
| `Number("0x10")` | `16` |
| `Number(" 4 ")` | `4` |
| `Number("")` | `0` |
| `Number("x")` | `NaN` |

An array and an object are made primitive as the
[operators](../../operators/conversions/README.md) make them. Where a `valueOf`
or a `toString` throws, so does the conversion
([failure is one outcome](../../principles/failure/README.md)).

`Number(x)` is the language's conversion to a number that accepts a `bigint`.
Unary `+` converts as it does, but throws on a `bigint`
([unary plus](../../operators/unary-plus/README.md)).

## An Expression Like Any Other

The conversion is a value like any other:

```js
-Number("1")      // an operand
Number(a) * 2     // an operand
Number(a).x       // a base
```

It can even be a callee, however little calling a number is worth.

It is also the one key computed at run time, `a[Number(i)]`
([property access](../../property-access/README.md)).

## `Number` Is a Reserved Word

`Number` is one of the names the language reserves, with `Array`, `Object`
([built-in static functions](../../built-ins/static-functions/README.md)) and
`String` ([string conversion](../string/README.md)). A module cannot bind it as
a `const`, a parameter or an import's local name
([shared values](../../bindings/constants/README.md)), and it is no value.

It stands only:

- as the callee of a call, `Number(x)`;
- as the namespace of the four predicates the language admits:
  `Number.isInteger`, `Number.isSafeInteger`, `Number.isNaN` and
  `Number.isFinite`;
- as the namespace of the numeric constants `Number.MAX_SAFE_INTEGER`,
  `Number.MIN_SAFE_INTEGER`, `Number.MAX_VALUE` and `Number.MIN_VALUE`, read
  unguarded. Each constant is desugared to its value
  ([static members](../../built-ins/static-functions/README.md#numeric-constants)).

Anywhere else it is a compilation error, `reserved word`, each an admission of
its own:

```js
Number                 // bare
const f = Number;
Number.parseFloat(x)   // any other member
```

A key or a property name is not a reference, so `{ Number: 1 }` and `o.Number`
mean what they mean in JavaScript.

### Why Reserve It

The word is reserved for the guarantee `undefined`, `NaN` and `Infinity` already
have ([numbers](../../values/numbers/README.md)): a global word means one thing
wherever it stands.

- **One meaning.** `Number(x)` is the conversion in every module, so a reader,
  an agent or a tool reads it without resolving a scope. In JavaScript a module
  that binds the word, `const Number = x => x;`, the shadowing linters flag,
  makes every `Number(…)` after it something else.
- **Room to grow.** A member of the namespace admitted later, `Number.parseFloat`
  say, cannot change what an existing module means, since no module could have
  bound the word.

The one JavaScript spelling it costs, a module rebinding a standard global, is
refused at compile time rather than read another way.

## Call Shapes

The conversion is an operator, not a function
([operators and functions](../../principles/operators-and-functions/README.md)),
so `Number()` and `Number(x)` are all the call shapes it has.

| Source | Result |
|--------|--------|
| `Number()` | `0`, as in JavaScript |
| `Number(x)` | the conversion |
| `Number(a, b)`, `Number(...a)` | refused by design: `Number takes one argument` |
| `Number?.(x)` | refused at the word: `reserved word` |

A guard asks whether a value is nullish, and an operator is no value, so
`Number?.(x)` asks nothing. JavaScript, whose `Number` is never nullish, reads
it as `Number(x)`.

## Outputs

- **EDAG**: `['Number', exp]`, which the graph output preserves and every
  executor answers. The front end folds nothing: `Number("1")` reaches the graph as a
  node, as `~1` does. `Number()` reaches the graph as the literal `0`, folded as
  `-1` is.
- **FunctionalScript writer**: the value where the module's initialization computes
  it, `Number(1 + 2)` being `3`; in a function, over an argument, spelled back with
  the operand an argument, `Number(1+$0)`.

## Examples

```js
export default (...a) => [Number(String(a[0])), Number("0x10"), Number(1n), Number("") + a[0]];
```

Called with `7` it returns `[7, 16, 1, 7]`; called with `0.5`, `[0.5, 16, 1, 0.5]`.

## Reference

- ECMA-262: [ToNumber](https://tc39.es/ecma262/#sec-tonumber), [Number()](https://tc39.es/ecma262/#sec-number-constructor-number-value)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/Number>
