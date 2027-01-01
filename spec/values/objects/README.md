# Objects

```js
export default {
    a: "hello",
    "b": 2,
    ["c"]: [1, 2],
};
```

An object is an immutable collection of properties, each identified by a string
key and associated with a value.

An object:

- may be empty;
- may end with a trailing comma, like an array.

## Shorthand

A member may be a name alone, the **shorthand** JavaScript reads as the name
twice: `{ a }` is `{ a: a }`. The name is the key, and a reference to the name,
a `const`, an import or a parameter, is the value, resolved as any reference is.

```js
const a = 1;
const b = [a];
export default { a, b, c: 3 };   // { a: 1, b: [1], c: 3 }
```

Only the identifier spelling has the shorthand, and the name must refer to a
binding: `NaN`, `Infinity` and `undefined` are
[reserved words](../numbers/README.md#nan-and-infinity) that denote a value and
name no binding.

## Property Order and Duplicate Keys

An object's properties keep the order in which they were created, except that
array-index keys (`"0"`, `"1"`, …) come first, in ascending order, as in
JavaScript:

```js
export default { b: 1, 2: 1, a: 1, 1: 1 };
```

has the keys `1`, `2`, `b`, `a`.

When a key appears again, whether written, computed or copied by a spread, the
later value wins and the key keeps its first position. Different spellings of one
key are one key:

```js
export default [{ x: 1, y: 2, x: 3 }, { 0x70: 'a', 112: 'b', "112": 'c' }];
```

is `[{ x: 3, y: 2 }, { "112": 'c' }]`. An earlier member's value is still
evaluated even when a later key overwrites it.

## Object Spread

A member may be a **spread**, `...` and any value, at any position and any number
of times:

```js
const o = { a: 1, b: 2 };
export default [{ ...o, c: 3 }, { a: 0, ...o }, { ...o, a: 0 }, { ...'ab' }, { ...null }];
// [{ a: 1, b: 2, c: 3 }, { a: 1, b: 2 }, { a: 0, b: 2 }, { 0: 'a', 1: 'b' }, {}]
```

The operand is evaluated in its place among the members, left to right. Its own
enumerable string-keyed properties are copied in, in its own property order, as
JavaScript's `CopyDataProperties` copies them. A copied key behaves as a written
one ([duplicate keys](#property-order-and-duplicate-keys)).

What each value contributes agrees with JavaScript:

| Operand | Contributes |
|---------|-------------|
| an object | its own properties, in [property order](#property-order-and-duplicate-keys) |
| an array | its elements, keyed `'0'`, `'1'`, … |
| a string | one property per UTF-16 code unit, not per code point: `{ ...'😀' }` is `{ 0: '\ud83d', 1: '\ude00' }` |
| anything else: `null`, `undefined`, a boolean, a number, a `bigint`, a function | nothing: `{ ...null }` is `{}` |

The two spreads read a string differently, in JavaScript and here:
`{ ...'😀' }` has two properties, where `[...'😀']` is `['😀']`.

So, unlike an [array's spread](../arrays/README.md#spread), copying these
properties never throws; evaluating the operand still may.

A function contributes nothing:

```js
export default { ...(() => 1) };
```

writes `{}` as JSON and `export default {};` as DataJS.

A copied `__proto__` key is an ordinary own property, as JavaScript's
`CreateDataProperty` makes it: `{ ...{ ['__proto__']: 1 } }` owns a property
named `__proto__` and has no new prototype
([the `__proto__` key](#the-__proto__-key)).

### Outputs

The value outputs, and the code outputs for what is computed ahead of time, write
the object the spread made: `{ ...{ a: 1 }, c: 3 }` is `{ a: 1, c: 3 }`. A spread
in an object that reads a function's argument is kept:

| Output | `export default o => ({ ...o, c: 3 });` |
|--------|-----------------------------------------|
| `.js`, `.f.js` | the spread, `export default ($0)=>{return {...$0,"c":3};};` |
| `.rs` | the spread |
| EDAG | its `['...', exp]` entry |

EDAG is the program as written, so it keeps a constant spread too:
`{ ...{ a: 1 } }` is a different graph from `{ a: 1 }`.

Which keys an object with a kept spread has is known only once the operand is. So
a read of such an object is kept as well, and no member before the spread is
dropped as overwritten: `{ a: 1, ...o, a: 2 }` is written whole.

## Members Holding `undefined`

A member may hold any value, `undefined` included, and a member holding
`undefined` is still an own property, as in JavaScript: it keeps its key and that
key's position.

| Object | Keys | Note |
|--------|------|------|
| `{ x: undefined }` | `x` | not `{}`, although reading `x` gives `undefined` from both |
| `{ x: 1, x: undefined }` | `x` | `.x` is `undefined` |
| `{ x: undefined, y: 2, x: 3 }` | `x`, `y` | in that order |

A DataJS or FunctionalScript output writes the member, `{"x":undefined}`
([output](../../command-line/output/README.md)).

## Property Keys

A key is written in one of four ways, which mix freely inside one object:

| Form | Example |
|------|---------|
| string literal | `{ "a": 1 }` |
| identifier | `{ a: 1 }` |
| Number literal | `{ 0x70: 1 }`, `{ 3e7: true }` |
| computed | `{ ["a"]: 1 }`, `{ [k]: 1 }` |

The string and identifier forms spell a constant string key.

An identifier key is an [identifier](../../lexical/identifiers/README.md): ASCII
letters, digits, `_` and `$`, not starting with a digit. It may be a reserved
word, `{ if: 1 }`, as it may in JavaScript. A key no identifier spells is written
as a string: `{ "é": 1 }`, `{ "a-b": 1 }`.

### Computed Keys

The brackets of a computed key hold any value, as an index's do. A string literal
there is the same constant key by another spelling.

The key is evaluated where the object is built, after the members before it and
before its own value, as JavaScript evaluates a literal. It is converted to a
property key as JavaScript's `ToPropertyKey` converts it:

| Key | Property name |
|-----|---------------|
| a string | the string |
| `[1]` | `"1"` |
| `[null]` | `"null"` |
| `[[1, 2]]` | `"1,2"` |

```js
const k = 'a';
export default (i) => ({ [k]: 1, [k + 'b']: 2, [i]: 3 });
// ({ a: 1, ab: 2, [i]: 3 }); called with 0, { a: 1, ab: 2, 0: 3 }
```

A computed key that is a constant is that constant: `{ ["a"]: 1 }` and
`{ a: 1 }` are the same literal, and so is this one, `k` being the literal it is
bound to:

```js
const k = 'a';
export default { [k]: 1 };
```

In an object that reads a function's argument, here `i`, the FunctionalScript
output keeps a computed key in brackets unless it is a constant string. A value written by any output has string
keys ([output](../../command-line/output/README.md)):

| Source | In a function of `i` | As a value |
|--------|----------------------|------------|
| `{ [0]: i }` | `{ [0]: i }` | the key `"0"` |
| `{ ["a"]: i }` | `{ "a": i }` | the key `"a"` |
| `{ [i]: 1 }` | `{ [i]: 1 }` | the key `i` converts to |

### Built-in Names as Keys

A key may be any name, one a built-in prototype gives a value included:
`{ constructor: 1, toString: 2, push: 3 }` is an object that owns those three
properties, as in JavaScript, whichever spelling each key takes. `__proto__` is
the one key with a rule of its own ([below](#the-__proto__-key)).

### Reserved Names as Keys

Reserved names such as `NaN`, `Infinity` and `undefined` may be used as property
names, and after a `.` in a property access, as in JavaScript:

```js
export default { NaN: 1, Infinity: 2, undefined: 3 };
```

`-Infinity` cannot be used as an unquoted property name, because it is an
expression, not an identifier. Use a string literal or a computed property key
instead: `{ '-Infinity': 1 }` or `{ [-Infinity]: 1 }`, both with the key
`"-Infinity"`.

### Number Literal Keys

Numeric literal keys are equivalent to their computed forms: `{ 0x70: 'a' }` is
`{ [0x70]: 'a' }`. During object construction, their numeric values are converted
to string property names, as in JavaScript. Any number spelling may be a key:

| Source | Property name |
|--------|---------------|
| `{ 0x70: 'a' }` | `"112"` |
| `{ 1.50: 'a' }` | `"1.5"` |
| `{ 1e3: 'a' }` | `"1000"` |

A negative key is written in computed form, `{ [-1]: true }`, since `-1` is an
expression, not a literal.

## The `__proto__` Key

FunctionalScript has no prototype chains. In JavaScript, the property definitions
`__proto__: v` and `"__proto__": v` have special semantics: they can set the
object's prototype, and never create an own property.

FunctionalScript could only read them as ordinary properties, which is not what
they mean in JavaScript, so it rejects them. A property named `__proto__` is
defined with a computed key or the [shorthand](#shorthand):

| Source | JavaScript | FunctionalScript |
|--------|------------|------------------|
| `{ __proto__: v }` | can set the prototype | rejected |
| `{ "__proto__": v }` | can set the prototype | rejected |
| `{ ["__proto__"]: v }` | an own property `__proto__` | the same |
| `{ __proto__ }` | an own property `__proto__` | the same |

### JSON and Modules Read the Key Differently

In a JSON document, `"__proto__"` is an ordinary key: `JSON.parse` makes it an own
property. In a JavaScript module, the same text sets the prototype.

`fjs compile` follows each language, and the extension of each file **named on
the command line** picks the language:

```sh
fjs compile input.f.js output.data.js   # {["__proto__"]:1}
fjs compile input.f.js output.json      # {"__proto__":1}
fjs compile input.json  output.data.js  # reads {"__proto__":1} as a property
```

A property named `__proto__` survives a conversion between the two:
`proto.json → a.data.js → out.json` gives back the same value, with the key
spelled the way each language needs:

- **JavaScript output** writes `["__proto__"]`: the only spelling that recreates
  the property without a binding named `__proto__`.
- **JSON output** writes `"__proto__"`: `JSON.parse` has no prototype rule, and
  brackets are not JSON.

## Examples

```js
export default (...a) => {
    const o = { a: "hello", "b": a[0], ["c"]: [1, 2] };
    return Object.entries(o).length + o.b;
};
```

Called with `1` it returns `4`; called with `2`, `5`.

## Reference

- ECMA-262: [Object initializer](https://tc39.es/ecma262/#sec-object-initializer)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Object_initializer>
