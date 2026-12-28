# Numbers

```js
export default [0, -42.5, 3e2, 1E-7];
```

FunctionalScript numbers are IEEE 754 double-precision floating-point values,
with the same semantics as JavaScript numbers, except that every `NaN` is the
same value ([one `NaN`](#one-nan)).

A number is written with JSON number syntax less its sign: an integer part, an
optional fraction, an optional exponent. A leading `-` is not part of the literal
but the unary minus applied to it ([below](#negative-numbers)), which is why
`- 42.5` is the same value written with a space.

## Decimal Literals

A literal denotes the IEEE 754 double nearest its decimal value, as it does in
JavaScript and in `JSON.parse`. A `.json` input reads its numbers the same way.

| Literal | Value | Why |
|---------|-------|-----|
| `9007199254740993` | `9007199254740992` | digits beyond a double's precision round away |
| `1e400` | `Infinity` | too large for a double |
| `1e-400` | `0` | too small for a double |
| `-1e-400` | `-0` | the negation of `0` |

An overflowed literal is an `Infinity` like any other, written as the word where
a format has one ([output](../../command-line/output/README.md)).

## Hexadecimal Literals

A number may be written in hexadecimal, as JavaScript writes it: `0x` or `0X`,
then one or more digits `0`–`9`, `a`–`f` or `A`–`F`. It denotes the double
nearest the integer its digits spell, as a decimal literal does.

```js
export default [0xFF, 0XfF, 0x10e1];
```

| Source | Value | Why |
|--------|-------|-----|
| `0xFF` | `255` | |
| `0x20000000000001` | `9007199254740992` | rounded to the nearest double |
| `0x10e1` | `4321` | after `0x`, `e` is a digit, not an exponent |
| `0x10.length` | an access | a `.` after the digits is the next token, as in JavaScript |

A hexadecimal literal has no fraction and no exponent.

## Binary Literals

A number may be written in binary, as JavaScript writes it: `0b` or `0B`, then one
or more `0` or `1` digits. It rounds to the nearest double, as decimal and
hexadecimal literals do, and has no fraction or exponent.

| Source | Value |
|--------|-------|
| `0b101010` | `42` |
| `0B101n` | `5n`, an exact `bigint` at any width |
| `-0b0` | `-0` |

## Octal Literals

An octal literal is `0o` or `0O`, then one or more digits `0`–`7`. It follows the
same radix rules: no fraction or exponent, numbers rounded to the nearest double,
`bigint`s exact.

| Source | Value |
|--------|-------|
| `0o17`, `0O17` | `15` |
| `0o17n`, `0O17n` | `15n` |
| `-0o0` | `-0` |

## Numeric Separators

A single `_` may separate digits in decimal integer parts, fractions and
exponents, and in binary, octal or hexadecimal digits. Separators do not change
the value:

```js
1_000          // 1000
1.2_5e1_0      // 12500000000
0b1010_0011    // 163
0o7_7          // 63
0xFF_FF        // 65535
1_000n         // 1000n
```

## The Spelling Is Not the Value

Every output writes a number in decimal, whatever its spelling: `0xFF` is written
exactly as `255` is, `255` in the `.js`, DataJS, JSON and EDAG outputs and the
double's bits in `.rs`. Two modules that differ only in a number's spelling are
one graph, as two that differ only in a string's quotes are.

A leading `+` is the [unary plus](../../operators/unary-plus/README.md)
operator, as a leading `-` is unary minus. JSON and DataJS keep their own numeric
grammars.

## `NaN` and `Infinity`

The three numbers JSON cannot spell are written as the words JavaScript gives
them, exactly as DataJS writes them:

```js
export default [NaN, Infinity, -Infinity];
```

`NaN` and `Infinity` are reserved words, like `undefined`: a module cannot bind
or shadow them, so each denotes its value wherever a value stands.

`Array` is reserved the same way, for a different reason: it denotes no value
here, and is the one word the right side of `instanceof` may be
([`instanceof`](../../operators/instanceof/README.md)), so a module that could
bind it would mean something else by it.

### As Property Names

Reserved words still name a property, exactly as in JavaScript, where a property
is named by an `IdentifierName` and a value by an `IdentifierReference`:

| Source | Means |
|--------|-------|
| `{ NaN: 1 }` | a key, the string `"NaN"` |
| `a.NaN` | an access of the property `"NaN"` |

`-Infinity` names nothing in either language: it is two tokens in both, the
operator and the word, which no property name may be.

## One `NaN`

**FunctionalScript has one `NaN`.** IEEE 754 gives a `NaN` a sign and a payload,
and a JavaScript program can read them, through a typed array or a `DataView`,
which FunctionalScript has none of. Nothing else tells two `NaN`s apart: every
operator, coercion and comparison treats each the same, `Object.is` included, and
each is written as the word `NaN`.

So a `NaN`'s bits are not serializable data, hence not an observation and not a
compatibility question ([principles](../../principles/compatibility/README.md)). Every `NaN` is
the one value, and a writer may spell them all as one: the Rust writer spells
each as the quiet `NaN` with an empty payload.

## Negative Numbers

The `-` is the **unary minus operator**. `~` (bitwise not), `!` (logical not) and
`typeof` are the other prefixes ([operators](../../operators/README.md)). None is
part of the literal after it:

```js
-42.5      // the negation of 42.5
- 42.5     // the same value, written with a space
-NaN       // a value, as JavaScript has it
-Infinity  // a value, as JavaScript has it
```

Each binds looser than a property access or a call, as in JavaScript:

```js
-1 .x      // -(1 .x)
-1()       // -(1())
```

What a prefix takes, and where one may stand next to `**`, follow JavaScript
([precedence](../../operators/precedence/README.md)): `2 ** -2` is `2 ** (-2)`.

Two adjacent `-` characters are the decrement operator, so a negation of a
negation is spaced or grouped. `~` and `!` have no such token, in JavaScript or
here:

```js
- -1       // a negation of a negation
-(-1)      // the same
~~1        // two bitwise nots, the same as ~ ~1
!!1        // two logical nots
```

## Negation in the Graph

A negative number is an expression rather than a literal *in the syntax*. The
graph is another matter: lowering folds a negation into a leaf when its operand
lowers to a number or a `bigint`, since negating one is exact arithmetic. So the
EDAG of `-1` is the leaf `-1`, not an operation.

The operand is judged as lowered, not as written. These fold:

- a numeric literal, `NaN` or `Infinity`;
- a `const` holding a number or a `bigint`, a captured one included;
- another folded negation, so this module's value is the leaf `1`:

  ```js
  const a = 1;
  export default - -a;
  ```

  and its FunctionalScript output is `export default 1;`;
- an import of a number or a `bigint`, where it lowers to that value: from a
  module that computes nothing but its default export, as a JSON document does.

These stay an operation:

- an import from any other module, which lowers to that module's computation:
  its statement sequence, or a read of its export object when the module exports
  more than `default`;
- a negation of a string, a boolean, `null`, `undefined` or a container, since
  folding it would mean saying what that value converts to;
- a negation of an access, a parameter or a call, whose value lowering does not
  compute.

No other operator folds, even over numbers: `~1` and `1 + 2` stay nodes, and
`-1 * 2` multiplies the leaf `-1`.

## Negation in Value Outputs

A `.json` or DataJS output computes a negation that survives lowering, using
JavaScript's coercion rules. A `bigint` stays a `bigint`, any other primitive
converts to a number, and an array or an object first goes through
`ToPrimitive`:

| Expression | Value |
|------------|-------|
| `-"2"` | `-2` |
| `-true` | `-1` |
| `-null`, `-""` | `-0` |
| `-undefined`, `-"abc"` | `NaN` |
| `-[5]` | `-5` |
| `-{}` | `NaN` |

Own `valueOf` or `toString` functions take part in that conversion and can fail.
DataJS writes every result. The EDAG and FunctionalScript outputs keep an
unfolded negation as code ([output](../../command-line/output/README.md)).

## Examples

```js
export default (...a) => [0, -42.5, 3e2, 1E-7][Number(a[0])] * 2;
```

Called with `0`, `1`, `2` and `3` it returns `0`, `-85`, `600` and `2e-7`.

## Reference

- ECMA-262: [Numeric literals](https://tc39.es/ecma262/#sec-literals-numeric-literals), [The Number type](https://tc39.es/ecma262/#sec-ecmascript-language-types-number-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#numeric_literals>
