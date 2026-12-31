# Destructuring

```js
const { a, "%": [c, d], length } = { a: null, "%": [true, false] };
export const { x, y } = { x: 1, y: [2] };
const f = ([first, { second }], ...r) => [first, second, r];
export default [a, c, d, length, f];
```

A **pattern** may stand in place of a name in:

- a `const`, a module's or a body's, exported or not;
- a `let`;
- a fixed [parameter](../../functions/parameters/README.md);
- a declaration in a [`for…of` header](../../control-flow/loops/README.md), with
  the current item as its source.

Each name in a pattern is a binding under the same rule as a name alone
([constants](../constants/README.md#names)). It names the part of the value its
path reads, as in JavaScript, and the initializer is evaluated once, however many
names read it.

Outside a `for…of` header, every destructuring declaration, a `let` pattern
included, has an initializer; only a
[named `let`](../variables/README.md#declarations-without-initializers) may omit
one.

## Pattern Forms

| Form | Spellings |
|------|-----------|
| object pattern | `{ p, … }`, each property a shorthand name or a key and a target |
| object property | `a`, `a: t`, `"a": t`, `0: t`, `["a"]: t`, `[3]: t` |
| array pattern | `[t, …]`, each item a target or an elision, `[, t]` |
| target | a name, or a pattern again |
| array rest | `[a, ...r]` |
| object rest | `{ a, ...rest }` |
| default | `{ a = 5 }`, `{ key: a = 5 }`, `[a = 5]`, `{ item: { a } = { a: 5 } }` |

A trailing comma is allowed, except after a rest element.

## A Pattern Is Sugar Over Reads

A pattern is sugar over reads the language has, and that is its whole semantics.
The graph output writes the reads, and so does a code output in a function that
makes them of its arguments, as a guard is written as its conditional
([functions](../../functions/README.md)):

| Pattern | Written as |
|---------|------------|
| `const [c, d] = v;` | `const $0=v instanceof Array?v:[...v];`, then `$0[0]` and `$0[1]` |
| `const [, b] = v;` | `(v instanceof Array?v:[...v])[1]` |

Every read is established whether or not a name reads it, as every `const` is
([shared values](../constants/README.md)): `const { a: { b } } = {};` throws at
load, as it throws in JavaScript. Which of a pattern's reads fails first is no
observation ([failure is one outcome](../../principles/failure/README.md)).

## Object Patterns

An object pattern's property is the [property access](../../property-access/README.md)
its key spells, with every rule of one:

| Source | Binds |
|--------|-------|
| `null` or `undefined` | throws, as JavaScript's `RequireObjectCoercible` throws |
| a string | what it owns: its code units by index, and its `length`; `const { [0]: first } = "ab";` binds `"a"` |
| a number, a boolean or a `bigint` | nothing it owns |
| a property the source does not own | `undefined`, as `GetV` reads through `ToObject` |

`length` reads an array's, a string's or a function's.

### Number Literal Keys

A Number literal key is the same read as its bracketed form:
`const { 0: first } = value;` reads the same property as
`const { [0]: first } = value;`. Renamed targets, nested patterns and defaults use
the same binding rules with either spelling.

A string or a number literal alone in brackets, `{ ["a"]: t }` or `{ [3]: t }`, is
the constant key an access admits in brackets
([constant keys](../../property-access/constant-keys/README.md)), read by the
literal's spelling as `"a": t` is.

## Array Patterns

An array pattern is the [spread](../../values/arrays/README.md#spread) of its source
and reads of the array the spread made, which is JavaScript's own reading: array
destructuring runs through `GetIterator` as a spread does.

- A source that is not iterable throws the same `TypeError`: `const [a] = {};`
  fails here as it fails there.
- A string yields its code points: `const [a] = '😀';` binds the two-unit string.
- The spread reads every element, where JavaScript's destructuring stops at the
  last target. No program here can observe the difference, there being no
  generator, no side effect and no infinite iterable.

### Elisions

An elision, `[, b]` or `[a, , c]`, skips a position: it binds and reads nothing,
and the element after it reads the next index of the spread.

- One after the last element, `[a, ,]`, is a position nothing reads.
- Elisions alone, `const [,] = v;`, bind nothing and keep the spread's failure, as
  the [empty pattern](#empty-patterns) does.

### Array Rest

`[a, ...r]` binds the remaining elements to a fresh array. Lowering uses the
existing `slice` intrinsic on the array the spread already made, starting after
the preceding positions:

| Pattern | Slice starts at |
|---------|-----------------|
| `[a, ...r]` | `1` |
| `[, a, ...r]` | `2`: elisions count though they bind no name |
| `[...r]` | `0`: a fresh array of the whole source |

- A source shorter than that prefix gives `[]`.
- Elements keep their identities, and repeated reads of one rest binding read
  that same array.
- Strings are spread into code points before slicing:
  `const [first, ...tail] = '😀x';` binds `first` to `'😀'` and `tail` to `['x']`.
- The rest target may itself be a pattern, as in `[a, ...[b, ...r]]` or
  `[...{ length }]`. Defaults inside that target still work, but the rest element
  itself has no default.
- It is last, with no trailing comma.

## Object Rest

`{ a, ...rest }` binds a fresh object with the source's remaining own enumerable
string properties.

- **Exclusions use source keys:** `{ a: renamed, ...rest }` excludes `a`, not
  `renamed`. Numeric literal keys are their string property names.
- **The copy keeps** property enumeration order, entries whose value is
  `undefined`, and the identities of copied values.
- **Identity:** repeated reads of `rest` read the same object; whether another
  evaluation makes a distinct one is the executor's to choose
  ([object identity](../../principles/identity/README.md)).
- **Order:** ordinary bindings and their defaults run before the copy, and the
  copy reads the original source even if a default reassigns the source variable.
- **The target** is an identifier, last, with no default or trailing comma. Unlike
  array rest, it is not another pattern.

What each source contributes:

| Source | Entries |
|--------|---------|
| an array | its enumerable indices |
| a string | its UTF-16 code-unit indices, not the code points of array destructuring |
| a number, a boolean or a `bigint` | none |
| `null` or `undefined` | throws, also for `{ ...rest }` and when `rest` is unused |

Lowering captures the source once and uses `Object.entries`, a filter over the
selected source keys, and `Object.fromEntries`; a rest-only pattern needs no
filter. This uses the existing runtime operations without a new EDAG instruction.
The entry arrays and the immutable reconstruction's quadratic copying fallback are
the cost of this shared implementation; backend substitutions can optimize it
without changing these semantics.

## Rest Positions

Array and object rest apply in declarations, exports, nested patterns, fixed
parameters and declaration `for…of` headers. A rest inside a fixed parameter
pattern adds no parameter: `([a, ...r]) => r` and `({ a, ...rest }) => rest` both
have `length` `1`.

## Defaults

A default, `= value`, may follow a name or a nested target inside a pattern. The
source property or element is read once into a hidden binding, then the selected
value is `read === undefined ? value : read`.

| Read | Takes |
|------|-------|
| an absent property, or an explicit `undefined` | the default |
| `null`, `false`, `0`, `''` | its own value |

- The fallback is evaluated only when selected.
- Its initialization stays required even when the bound name is unused.
- Bindings are resolved in order: `const { a = 5, b = a } = {};` binds both names
  to `5`.
- Existing capture and declaration checks still apply.

## Empty Patterns

An empty pattern binds nothing and keeps its failure, the check JavaScript gives a
caller through it:

| Pattern | Reads | Fails where |
|---------|-------|-------------|
| `const [] = v;` | the spread of `v` alone: `const $0=[...v];` | `v` is not iterable |
| `const {} = v;` | one property of `v`, its `length`, which every kind of value may own: `const $0=v.length;` | `v` is `null` or `undefined`, as `RequireObjectCoercible` fails |

The value of that read is no observation. An exported pattern exports each name it
binds, so `export const {} = o;` exports nothing
([exports](../../modules/exports/README.md)).

## Functions in Patterns

A pattern names no function as its whole value, so no name in it is a function's
own ([captures and self recursion](../../functions/captures/README.md)).

## Namespaces

An object pattern over a namespace, `Object` or `Number`, reads its members
([built-in static functions](../../built-ins/static-functions/README.md)), there
being no value to read them from:

| Pattern | Is |
|---------|----|
| `const { is } = Object;` | `const is = Object.is;` |
| `const { isInteger } = Number;` | `const isInteger = Number.isInteger;` |
| `const { entries } = Object;` | `const entries = Object.entries;`, though `entries` is a prototype name |
| `const {} = Object;` | nothing read: the namespace is never nullish |

A key the namespace admits is read whatever it spells.

## Parameter Patterns

A parameter pattern is one fixed parameter, its source the argument in its
position: `([a, { b }], c) => …` binds `a` and `b` from the first argument as
`const [a, { b }] = arg;` would.

- Its reads are the first entries of the function's body, so `(([]) => 0)({})`
  and `(({}) => 0)(null)` fail as they fail in JavaScript, whether the body is a
  block or an expression.
- It counts as one toward `length` and toward the limit of 16, as JavaScript
  counts it: `(({ a, b }) => 0).length` is `1`.
- Its names are parameters by every rule of one, and a nested function captures
  them as it captures any parameter.
- The rest parameter keeps a plain name.

### Defaults in a Parameter Pattern

A default inside a parameter pattern does not default the argument itself:

| Function | `length` | `f({})`, `f({ a: undefined })` | `f()` | `f(null)` |
|----------|----------|-------------------------------|-------|-----------|
| `const f = ({ a = 5 }) => a;` | `1` | `5` | throws | throws |
| `const f = ({ a = 5 } = {}) => a;` | `0` | `5` | `5` | throws |

### Not Supported Yet

A pattern under the rest parameter, `(...[a]) => a`, harmless JavaScript, is not
read yet and stops at its `[`. It is separate from a rest element inside a fixed
parameter pattern.

See
<https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring_assignment>.

## Examples

This page's example is a function of one number — nested object and array patterns with object and array rest in a fixed parameter, beside a named rest parameter.

```js
const f = ([first, { second, ...other }, ...tail], ...r) => [first, second, other, tail, r];
export default (...a) => {
    const { x, y: [z, ...tail] } = { x: a[0], y: [a[0] * 2, a[0] * 3] };
    return f([x, { second: z, label: 'value' }, ...tail], 3, 4);
};
```

For `1` this returns `[1, 2, { label: 'value' }, [3], [3, 4]]`; for `5` it
returns `[5, 10, { label: 'value' }, [15], [3, 4]]`.

## Reference

- ECMA-262: [Destructuring binding patterns](https://tc39.es/ecma262/#sec-destructuring-binding-patterns)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring>
