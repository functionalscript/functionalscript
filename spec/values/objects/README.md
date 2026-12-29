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
- may end with a trailing comma, like an array;
- takes the last value when one key is written twice, as in JavaScript.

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
one: when it is already present, the later value wins and the key keeps its first
position.

What each value contributes agrees with JavaScript:

| Operand | Contributes |
|---------|-------------|
| an object | its own properties: array-index keys first in ascending order, then the others in the order they were made |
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

The value outputs evaluate the members and spreads, then select and serialize the
result. The graph outputs write the spread itself:

| Output | What it writes |
|--------|----------------|
| `.js`, `.f.js` | the spread, `{ ...o, c: 3 }` |
| EDAG | its `['...', exp]` entry |
| `.rs` | the spread, through `nanvm-lib`'s `object_spread` |

A constant spread is not folded, so `{ ...{ a: 1 } }` is a different graph from
`{ a: 1 }`. With a spread among the members, which keys the literal has is known
only once the operand is: no key selects inside such a literal during source
reconstruction, and no member before a spread is dropped as overwritten.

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

Inside a function body, the FunctionalScript output keeps a computed key in
brackets unless it is a constant string. A value written by any output has string
keys ([output](../../command-line/output/README.md)):

| Source | In a function body | As a value |
|--------|--------------------|------------|
| `{ [0]: 1 }` | `{ [0]: 1 }` | `{ "0": 1 }` |
| `{ ["a"]: 1 }` | `{ "a": 1 }` | `{ "a": 1 }` |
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

A Number literal property name uses the same lowering as its computed form:
`{ 0x70: 'a' }` is `{ [0x70]: 'a' }`.

- The literal's numeric value, `112`, remains the key operand in FAST and EDAG;
  object construction converts it to the property name `"112"`.
- Decimal, hexadecimal, binary, exponent and numeric separator forms use the same
  number reader as a value.
- Graph outputs may write the key in brackets; value outputs write `"112"`.

The members keep their evaluation order and duplicate-key behavior:
`{ 0x70: 'a', 112: 'b', "112": 'c' }` has one property, `"112": 'c'`. An earlier
member's value is still evaluated even when a later key overwrites it.

A BigInt literal property name is not supported yet. A signed key uses the
computed form: `{ [-1]: true }`.

## The `__proto__` Key

A property named `__proto__` is written in brackets, or as the shorthand:

```js
export default { ["__proto__"]: 1 };
```

The [shorthand](#shorthand) `{ __proto__ }` denotes the same own property, as it
does in JavaScript, where the prototype rule names the keyed spellings alone.

In JavaScript the other two keyed spellings mean something else: they set the
prototype and make no own property.

```js
{ __proto__: v }      // sets [[Prototype]]; no own property
{ "__proto__": v }    // sets [[Prototype]]; no own property
{ ["__proto__"]: v }  // an ordinary own property named "__proto__"
```

FunctionalScript has no prototype chains at run time, so the bracketed spelling
is the one keyed spelling it reads.

### JSON and Modules Read the Key Differently

`"__proto__"` is an ordinary data key in a JSON document, where `JSON.parse` makes
it an own property, and a prototype assignment in a JavaScript module. It is the
only text the two languages disagree about; every other JSON document denotes the
same value in both.

Each language keeps its own reading, because each is right about itself. So
`fjs compile` reads and writes the key differently in each language, and the
extension of each file **named on the command line** picks the language:

```sh
fjs compile input.f.js output.data.js   # {["__proto__"]:1}
fjs compile input.f.js output.json      # {"__proto__":1}
fjs compile input.json  output.data.js  # reads {"__proto__":1} as a property
```

A JSON document therefore survives the loop `proto.json → a.data.js → out.json`
byte for byte, each hop spelling the key its own language's way. The disagreement
is about a *text*, not a value, so nothing is unreachable.

- **JavaScript output**: the bracketed form is what makes the module round-trip.
  Of the keyed spellings it is the only one whose evaluation reproduces the
  property, and the writer has no other, since the shorthand needs a binding named
  `__proto__` to refer to and an output binds none.
- **JSON output**: the plain key stays. `JSON.parse` has no prototype special
  case, so JSON already round-trips, and the bracketed form is not JSON at all.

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
