# String Conversion

```js
export default (...a) => [String(a[0]), String(42n), String([1, 2])];
```

`String(exp)` converts its operand to a string, as JavaScript's `String` does
when called.

## Results

| Operand | Result | Example |
|---------|--------|---------|
| a string | itself | |
| `null`, `undefined` | `"null"`, `"undefined"` | |
| a boolean | `"true"` or `"false"` | |
| a number | its decimal text | `String(-0)` is `"0"`, `String(NaN)` is `"NaN"` |
| a `bigint` | its decimal text | `String(42n)` is `"42"` |
| an array | its elements joined with commas, `null` and `undefined` as empty text | `String([1, [2, 3], null])` is `"1,2,3,"` |
| an object | through `toString`, then `valueOf` ([below](#objects)) | `String({ valueOf: () => 7 })` is `"[object Object]"` |
| a function | its [EDAG-derived text](../../principles/README.md#function-source-representation-exception) | |
| nothing: `String()` | `""` | |

## Objects

An object uses the string hint for primitive conversion:

1. Its `toString` is tried before its `valueOf`, each with no arguments.
2. A noncallable method, or a nonprimitive result, falls through to the next
   method.
3. An object with no own `toString` uses the ordinary `"[object Object]"` text.

If neither method produces a primitive, or a method throws, conversion fails
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)).

## Functions

A function becomes its
[EDAG-derived text](../../principles/README.md#function-source-representation-exception),
which describes its code without embedding captured values. In a program
compiled to WebAssembly or C it is `function () { [native code] }` for every function.

## An Expression Like Any Other

The conversion is an expression wherever a value may stand:

```js
String(x) + "!"    // an operand
String(x).length   // a base
```

## `String` Is a Reserved Word

`String` is reserved under the same global-name rule as `Number`. A module
cannot bind it as a `const`, a parameter or an import, and it has no standalone
value. These are compilation errors, with `reserved word`:

```js
const f = String;
String.fromCharCode(65)
```

A key or property name remains ordinary: `{ String: 1 }.String` is `1`.

Reserving the word lets every `String(x)` denote the conversion without
resolving a scope, and keeps future namespace members from changing the meaning
of existing bindings.

## Call Shapes

The conversion is an operator, not a function
([operators and functions](../../principles/README.md#operators-and-functions)),
so `String()` and `String(x)` are all the call shapes it has.

| Source | Result |
|--------|--------|
| `String()` | `""`, as in JavaScript |
| `String(x)` | the conversion |
| `String(a, b)`, `String(...a)` | refused by design at the word: `String takes one argument` |
| `String?.(x)` | refused at the word: `reserved word`, as `Number?.(x)` is ([number conversion](../number/README.md)) |
| `a[String(x)]` | refused, as every other unrecognized computed key is: a key computed at run time requires `Number(...)` ([property access](../../property-access/README.md)) |

## Outputs

| Output | What it does |
|--------|--------------|
| EDAG | `['String', exp]`, with no front-end folding |
| Rust | retains the operation |
| JSON, DataJS | evaluate it |
| FunctionalScript writer | `String(exp)` |

`String()` is the empty-string literal.

## Examples

```js
export default (...a) => [String(a[0]), String(42n), String([1, 2]), String(a[0] > 0)];
```

Called with `42` it returns `["42", "42", "1,2", "true"]`; called with `-0.5`, `["-0.5", "42", "1,2", "false"]`.

## Reference

- ECMA-262: [ToString](https://tc39.es/ecma262/#sec-tostring), [String()](https://tc39.es/ecma262/#sec-string-constructor-string-value)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/String>
