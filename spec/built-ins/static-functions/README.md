# Built-in Static Functions and Constants

```js
const { is, entries } = Object;
const { isInteger } = Number;
export default [Object.is(0, -0), is(NaN, NaN), [1, 1.5].map(isInteger), Number.isFinite("1"), entries({ b: 1, "0": 2 })];
```

## What Is Admitted

| Namespace | Members |
|-----------|---------|
| `Object` | `is`, `entries`, `keys`, `values`, `fromEntries` |
| `Number` | `isInteger`, `isSafeInteger`, `isNaN`, `isFinite`; the constants `MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER`, `MAX_VALUE`, `MIN_VALUE` |
| `Math` | `log2`, `trunc`, `floor`, `abs`, `sqrt`, `ceil`, `imul`, `max`, `min`, `fround`, `clz32`, `round` |
| `String` | `fromCharCode` |
| global | `encodeURIComponent` |

Each later member is an admission of its own.

## Static Functions Are Values

Each static function is a value, as in JavaScript: passed, compared, read as
`Object.is.length`, and one function however often it is read, so
`Object.is === Object.is`.

- **A call takes any number of arguments,** as in JavaScript, since a value is a
  function, not an operator: `Number.isInteger(1, 2)` is `true`
  ([operators and functions](../../principles/README.md#operators-and-functions)).
- **Both spellings of the read** are that value: `Object.is` and `Object["is"]`.
- **A call of it, guarded or not,** `Object.is?.(a, b)`, is a call of that value.

### Destructuring Is Sugar

`const { is } = Object;` is `const is = Object.is;`
([destructuring](../../bindings/destructuring/README.md)). An object pattern over
a namespace reads each of its keys as that access does, and a nested pattern reads
through the function as through any value. `const { entries } = Object;` works
too: the namespace admits `entries` before the rule that refuses a prototype name,
`Array.prototype`'s, as a key.

The sugar holds because no admitted static reads `this`. JavaScript runs
`const { is } = Object; is(a, b)` with `this` undefined, and each admitted function
answers alike detached and on its namespace, which the runtime's proof checks on
every engine the suite runs on.

### Reserved Words

`Object`, `Number`, `Math` and `String` are reserved words under the global-name
rule, reserved together with the members they admit. A namespace is closed at
compile time:

- a module cannot bind one as a `const`, a parameter or an import;
- none is a value on its own;
- `Number` is also the call `Number(x)`
  ([number conversion](../../conversions/number/README.md));
- `Object` stands in one other place, the
  [`entry` helper](../../property-access/entries/README.md)'s
  `Object.getOwnPropertyDescriptor`;
- a key or a property name stays ordinary: `{ Object: 1 }.Object` is `1`.

## Numeric Constants

| Constant | Value |
|----------|-------|
| `Number.MAX_SAFE_INTEGER` | `0x1f_ffff_ffff_ffff`, the largest safe integer |
| `Number.MIN_SAFE_INTEGER` | `-0x1f_ffff_ffff_ffff`, the smallest safe integer |
| `Number.MAX_VALUE` | `(2 - 2 ** -52) * 2 ** 1023`, the largest finite binary64 number |
| `Number.MIN_VALUE` | `2 ** -1074`, the smallest positive binary64 number, a subnormal; half of it is zero |

Beyond the safe integer range, distinct integers can round to the same number.

Each constant has three spellings, all reading the same value:

```js
Number.MAX_SAFE_INTEGER
Number["MAX_SAFE_INTEGER"]
const { MAX_SAFE_INTEGER: max } = Number;
```

- The compiler desugars the access to the numeric value; it needs no new graph
  operation or runtime function.
- The compiler reads the value from its host, and an independent numeric proof
  pins it on every engine.
- Calls and later property accesses are operations on the resulting number, with
  their ordinary semantics.
- `NaN` is spelled `NaN`.

## URI Component Encoding

`encodeURIComponent` is a first-class global function, implemented once in
FunctionalScript in the common runtime; no native URI encoder is needed.

1. It converts its argument to a string.
2. It keeps ASCII letters, digits and `-_.!~*'()`.
3. It writes every other character as uppercase UTF-8 percent escapes.

| Call | Result |
|------|--------|
| `encodeURIComponent('a/雪 😀')` | `'a%2F%E9%9B%AA%20%F0%9F%98%80'` |
| `encodeURIComponent()` | `'undefined'` |
| an unpaired UTF-16 surrogate | fails; the payload follows the [failure equivalence](../../principles/README.md#failure-is-one-outcome) |

- Its `length` is 1; additional arguments are evaluated and ignored.
- It can be saved in a binding, passed as a callback, or called through optional
  chaining:

  ```js
  const encode = encodeURIComponent;
  export default ['a/b', '雪'].map(encode);
  ```

- The global name is not rebound, and stays an ordinary property name.

## `Object` Functions

### `Object.is`

JavaScript's SameValue: it tells `0` from `-0` and holds `NaN` equal to itself,
where `===` says the opposite of both.

### `Object.entries`

JavaScript's too: a fresh array of fresh `[key, value]` pairs, one per enumerable
own string-keyed property, in JavaScript's own-key order: array-index keys
ascending, then every other key in insertion order. So the example's last element
is `[["0", 2], ["b", 1]]`.

| Argument | Entries |
|----------|---------|
| an object | its enumerable own string-keyed properties; an entry holding `undefined` is listed, as JavaScript lists it |
| an array | its elements, under their index strings |
| a string | its UTF-16 code units, under their index strings |
| a number, a boolean, a `bigint`, a function | none |
| `null`, `undefined` | fails |

### `Object.keys`

A fresh array of those keys alone, in the same order:
`Object.keys({ b: 1, "0": 2 })` is `["0", "b"]`.

- It includes a key whose value is `undefined`, and treats `__proto__` as an
  ordinary own data key.
- Arrays and strings contribute their enumerable index strings; strings use UTF-16
  indices, so `Object.keys("😀")` is `["0", "1"]`.
- Numbers, booleans, bigints and functions give an empty array.
- `null` and `undefined` fail, a call with no argument included.
- It has `length` 1, ignores additional arguments after they are evaluated, and
  works detached, as `const { keys } = Object`.

Its common-runtime body projects native entries through the shared array `map`
implementation; no native keys operation is added. FunctionalScript values have no
getters or proxies, so reading entry values while enumerating adds no observation.

### `Object.values`

The values from those same entries, in a fresh array:
`Object.values({ b: 1, "0": 2, absent: undefined })` is `[2, 1, undefined]`.

- Values keep their identity; no nested object or array is copied.
- Strings contribute UTF-16 code units: `Object.values("😀")` is
  `["\ud83d", "\ude00"]`.
- Other primitive inputs and functions give an empty array; nullish inputs fail.
- Like `Object.keys`, it has `length` 1, supports detached calls and namespace
  destructuring, and evaluates then ignores additional arguments.

Its body uses the same native entries and shared mapper, with no new native
operation.

### `Object.fromEntries`

It builds an object from an array of entries, as in JavaScript: a fresh object
with each element's `[0]` as a key, converted to a string, and its `[1]` as the
value, in order.

- A key written twice keeps its first position and its last value.
- `__proto__` is an own key like any other.
- An element that is not an object fails, as JavaScript's `TypeError` does.
- An argument that is not an array fails. JavaScript also takes any iterable,
  which the language builds none of but the array.

## `Number` Predicates

The four predicates are JavaScript's, none converting its argument:

| Predicate | True for |
|-----------|----------|
| `Number.isInteger` | an integer |
| `Number.isSafeInteger` | an integer within `2 ** 53 - 1` of `0` |
| `Number.isNaN` | `NaN` |
| `Number.isFinite` | a finite number: `Number.isFinite("1")` is `false`, where the global `isFinite("1")`, which converts, is `true` |

## `Math` Functions

`Math.log2`, `Math["log2"]` and `const { log2 } = Math` read the same function,
and so for every `Math` member.

| Function | Converts | Returns | `length` |
|----------|----------|---------|----------|
| `Math.min(...values)` | every argument, `ToNumber` | the least value | 2 |
| `Math.max(...values)` | every argument, `ToNumber` | the greatest value | 2 |
| `Math.sqrt(x)` | `ToNumber` | the non-negative square root | 1 |
| `Math.ceil(x)` | `ToNumber` | rounded toward positive infinity | 1 |
| `Math.floor(x)` | `ToNumber` | rounded toward negative infinity | 1 |
| `Math.trunc(x)` | `ToNumber` | rounded toward zero | 1 |
| `Math.round(x)` | `ToNumber` | the nearest integer, a tie toward positive infinity | 1 |
| `Math.abs(x)` | `ToNumber` | the absolute value | 1 |
| `Math.imul(a, b)` | `a`, then `b`, `ToUint32` | the low 32 product bits, as a signed 32-bit integer | 2 |
| `Math.clz32(x)` | `ToNumber`, then `ToUint32` | the leading zero bits of that 32-bit value, `0` to `32` | 1 |
| `Math.fround(x)` | `ToNumber` | rounded to binary32 precision | 1 |
| `Math.log2(x)` | `ToNumber` | the base-2 logarithm | 1 |

### Rules They Share

- **A bigint** argument, primitive or converted, throws, and so does a failed
  conversion.
- **Argument expressions** are evaluated before the call.
- **Extra arguments** to a unary function, or to `imul`, are evaluated but not
  converted.
- **A missing argument** to a unary function produces `NaN`; `clz32` and `imul`
  are below.

### `Math.min` and `Math.max`

| | `Math.min` | `Math.max` |
|-|-----------|-----------|
| no arguments | positive infinity | negative infinity |
| any converted `NaN` | `NaN`, but every remaining argument is still converted: `Math.min(NaN, 1n)` throws | `NaN`, likewise: `Math.max(NaN, 1n)` throws |
| after an infinity | conversion continues after negative infinity | conversion continues after positive infinity |
| zeros | negative zero beats positive zero in either order; either zero alone is kept | positive zero beats negative zero in either order; negative zero alone is kept |

Both have native function text and are native in Rust and core WASM. Rust corrects
its native `min`'s and `max`'s `NaN` and zero-tie behaviour in the variadic binding
the two share.

### Rounding: `ceil`, `floor`, `trunc`, `round`

| Call | Result |
|------|--------|
| `Math.ceil("1.1")` | `2` |
| `Math.ceil(-0.5)` | `-0` |
| `Math.floor("1.9")` | `1` |
| `Math.floor(-0.5)` | `-1` |
| `Math.trunc("-1.9")` | `-1` |
| `Math.trunc(-0.5)` | `-0` |
| `Math.round(2.5)` | `3` |
| `Math.round(-2.5)` | `-2` |
| `Math.round(0.49999999999999994)` | `0` |

- Both zeros, the infinities and `NaN` stay unchanged by all four.
- In `Math.round`, a value from `-0.5` up to zero rounds to `-0`. It is not the
  floor of `x + 0.5`, which rounds before the floor is taken: an odd integer from
  `2 ** 52` is itself.
- `ceil`, `floor` and `trunc` are native in every executor, Rust and core WASM
  both supplying compatible operations.
- `round` has one FJS common-runtime body for every backend, over the native
  floor: neither Rust's `f64::round`, which rounds a tie away from zero, nor core
  WASM's `f64.nearest`, which rounds it to even, is JavaScript's rule. Its text is
  `function round() { [native code] }`.

### `Math.sqrt` and `Math.abs`

| Call | Result |
|------|--------|
| `Math.sqrt("9")` | `3` |
| `Math.sqrt(-0)` | `-0`; both zeros are kept |
| `Math.sqrt(Infinity)` | `Infinity` |
| `Math.sqrt(-1)`, `Math.sqrt(-Infinity)`, `Math.sqrt(NaN)` | `NaN` |
| `Math.abs("-1.9")` | `1.9` |
| `Math.abs(-0)` | positive zero |
| `Math.abs(-Infinity)` | positive infinity |
| `Math.abs(NaN)` | `NaN` |

Both are native in Rust and core WASM.

### `Math.imul`

`Math.imul(0xffff_ffff, 5)` is `-5`.

- Finite fractions truncate toward zero; integers reduce modulo `2 ** 32`; zeros,
  infinities and `NaN` become zero.
- Missing operands become zero through `undefined`, so `Math.imul()` and
  `Math.imul(3)` return positive zero.
- The first conversion completes before the second begins.
- It uses a compatible native operation in Rust and core WASM, without
  dependencies.

### `Math.clz32`

| Call | Result |
|------|--------|
| `Math.clz32(1)` | `31` |
| `Math.clz32(0x8000_0000)` | `0` |
| `Math.clz32(-1)` | `0` |
| `Math.clz32(2 ** 32 + 1)` | `31`: an integer is reduced modulo `2 ** 32` first |
| `Math.clz32(0)`, and what the conversion makes zero: `-0`, `NaN`, both infinities, a fraction below one, an omitted argument | `32` |

A fraction is truncated toward zero first. Its text is
`function clz32() { [native code] }`. It is native: Rust's `u32::leading_zeros`
and core WASM's `i32.clz` answer as JavaScript does.

### `Math.fround`

It returns an ordinary FJS number, rounded to the nearest binary32 value, an exact
halfway case choosing the even significand:

| Call | Result |
|------|--------|
| `Math.fround(1 + 2 ** -24)` | `1` |
| `Math.fround(1 + 3 * 2 ** -24)` | `1 + 2 ** -22` |

- Signed zero, `NaN` and the infinities are kept.
- Tiny negative values can round to negative zero; overflow produces the
  corresponding infinity; subnormals are kept.
- Its text is `function fround() { [native code] }`. One FJS common-runtime body
  supplies the conversion and the numeric operation for every backend; no native
  `fround` binding is added.

### `Math.log2`

| Argument | Result |
|----------|--------|
| `"8"` | `3` |
| a BigInt | throws |
| `NaN`, a negative number | `NaN` |
| either zero | `-Infinity` |
| `1` | positive zero |
| positive infinity | positive infinity |
| omitted | `NaN` |

- Extra arguments are ignored.
- Ordinary positive results are implementation-approximated, as ECMAScript
  specifies.
- Its text is `function log2() { [native code] }`. The common runtime supplies the
  numerical body for the interpreter and Rust; WASM can compile that same body
  without an external math library.

## `String.fromCharCode`

`String.fromCharCode(...codes)` is a native static that builds a string from its
arguments converted to UTF-16 code units.

- It keeps lone surrogates, and wraps values modulo `0x1_0000`.
- An empty call returns `''`.
- It reads no `this`, so `const { fromCharCode } = String; fromCharCode(5, 6)`
  works.
- `fromCharCode.length` is `1`, though it accepts any number of arguments.

## In the Graph and the Runtimes

Each read reaches the graph as the node of its name, `['Object.is']` or
`['Number.isInteger']`, and a call of it as the ordinary call,
`['()', ['Object.is'], [a, b]]`.

- **One body.** Each body is written once, in the `statics` table of the runtime,
  a VM's and no module's (a module calls the built-in). It is checked there
  against the host's own for exact semantic cases, with separate numerical
  accuracy cases for `Math.log2`.
- **Every executor answers the node from it.** An executor with no binding for it
  fails, naming it, rather than answer.
- **Native primitives:** `Object.entries`, `String.fromCharCode`, and the admitted
  `Math` functions other than `log2`, `fround` and `round`. Every executor binds
  them, and the text `String(Object.entries)` is
  `function entries() { [native code] }`, the NativeFunction syntax ECMAScript
  requires of a built-in, there being no EDAG to render
  ([function source](../../principles/README.md#function-source-representation-exception)).
- **Bodies:** the others, `Object.keys`, `Object.values`, `Object.fromEntries`,
  `Math.log2`, `Math.fround` and `Math.round` among them.

The graph outputs write the node back:

| Output | Writes |
|--------|--------|
| FunctionalScript | its name, `Object.is` |
| Rust | the binding the VM answers: a body from the one runtime NaNVM holds, or, for `Object.entries`, a built-in identified by its name, which nothing creates or holds |

So every read there is one function too.

## Examples

```js
const { is } = Object;
const { isInteger } = Number;
export default (...a) => [is(a[0], -0), isInteger(a[0]), Number.isFinite(1 / a[0]), Object.entries({ b: a[0], "0": 2 }), Math.fround(a[0]), encodeURIComponent(`n=${a[0]} /😀`), Number.MAX_VALUE];
```

Called with `0` it returns `[false, true, false, [["0", 2], ["b", 0]], 0, "n%3D0%20%2F%F0%9F%98%80", 1.7976931348623157e+308]`; called with `1.5`, `[false, false, true, [["0", 2], ["b", 1.5]], 1.5, "n%3D1.5%20%2F%F0%9F%98%80", 1.7976931348623157e+308]`; called with `0.1`, `[false, false, true, [["0", 2], ["b", 0.1]], 0.10000000149011612, "n%3D0.1%20%2F%F0%9F%98%80", 1.7976931348623157e+308]`.

## Reference

- ECMA-262: [Object.is](https://tc39.es/ecma262/#sec-object.is), [Object.entries](https://tc39.es/ecma262/#sec-object.entries), [Object.keys](https://tc39.es/ecma262/#sec-object.keys), [Object.values](https://tc39.es/ecma262/#sec-object.values), [Object.fromEntries](https://tc39.es/ecma262/#sec-object.fromentries), [Number.isInteger](https://tc39.es/ecma262/#sec-number.isinteger)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/is>, <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/entries>, <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/fromEntries>
