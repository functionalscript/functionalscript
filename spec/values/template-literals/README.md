# Template Literals

```js
const name = "world";
export default `Hello, ${name}!`;
// "Hello, world!"
```

Template literals are enclosed in backticks and can contain expressions inside
`${expression}`. Evaluating a template literal produces a string: the text around
the expressions, joined with each expression's value. FunctionalScript supports
untagged template literals only, with no function name before the backtick.

## Substitutions

Each substitution uses the ordinary full expression grammar, object literals,
function bodies and nested templates included. Empty templates and adjacent
substitutions are admitted too.

A template is an expression like any other: an operand, a call argument, or a
property-access base, as in `` `abc`.length ``.

## Text

The text around the expressions accepts these escapes:

| Escape | Denotes |
|--------|---------|
| JSON's escapes: `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`, `\uXXXX` | as in a string |
| `\u{…}` | a code point ([string escapes](../../lexical/string-escapes/README.md)) |
| `\xHH` | one UTF-16 code unit ([below](#hexadecimal-escapes)) |
| `\v` | U+000B, exactly as `\u000b` |
| `` \` `` | a backtick |
| `\${` | the text `${` |

Quotes stand raw. Only an unescaped `${` opens a substitution.

### Line Breaks

Literal LF, CR and CRLF are admitted:

- raw CR and CRLF cook to LF;
- escaped `\r` or `\u000D` stays CR;
- raw U+2028 and U+2029 keep their values.

### Hexadecimal Escapes

A hexadecimal escape consumes exactly two hexadecimal digits, in either case.
`\xHH` denotes the same single UTF-16 code unit as `\u00HH`, `\x80` through
`\xff` included; it is not a UTF-8 byte sequence. A following digit is ordinary
text: `\x414` denotes `A4`.

Hexadecimal and vertical-tab escapes are also admitted in single-quoted strings;
double-quoted strings keep their escape subset
([string escapes](../../lexical/string-escapes/README.md)).

### NUL

Write NUL as the fixed-width `\u0000` or `\x00`:

```js
`\u0000${"key"}\u0000`
```

## Lowering

The compiler converts each substitution with
[String](../../conversions/string/README.md), then joins the conversions and the
nonempty pieces of text, with their escapes applied, in source order with
left-associated binary `+`.

| Template | Same meaning and EDAG as |
|----------|--------------------------|
| `` `hello ${a}!` `` | `"hello " + String(a) + "!"` |
| `` `${x}` `` | `String(x)` |
| `` `${1}${2}` `` | `String(1) + String(2)`, which is `"12"` |
| `` `abc` `` | `"abc"`: a template without substitutions is its string leaf |

The EDAG of the first, with `A` the lowered expression for `a`:

```js
['+', ['+', 'hello ', ['String', A]], '!']
```

Skipping empty pieces of text preserves every conversion.

## Results

The result of a successful template evaluation is always a string. Evaluation or
conversion failure propagates under
[failure is one outcome](../../principles/failure/README.md): the
graph construction order does not impose evaluation-count or source-order
barriers on failing computations. Function conversion follows the
[function-source representation exception](../../principles/function-text/README.md).

### `String` and `+` Differ for Objects

Explicit string conversion matters for objects: `String` tries `toString` before
`valueOf`, whereas raw `+` coercion tries them in the opposite order.

```js
const a = { valueOf: () => 7, toString: () => "a" };
export default ["hello " + a + "!", `hello ${a}!`];
// ["hello 7!", "hello a!"]
```

## More Examples

```js
``;                      // ""
`abc`;                   // "abc"
`${1n}:${undefined}`;    // "1:undefined"
`sum: ${1 + 2}`;         // "sum: 3"
`${{ x: 1 }.x}`;         // "1"
`${`${1}`}!`;            // "1!"
`literal \${a}`;         // "literal ${a}"
`\``;                    // "`"
`\u0000${"key"}\u0000`;  // "\u0000key\u0000"
`line
break`;                  // "line\nbreak"
```

## Outputs

Every template is FunctionalScript source syntax, a template without
substitutions included; cooking does not classify it as JSON or DataJS.

| Output | What it writes |
|--------|----------------|
| FunctionalScript | a string, or the explicit `String`/`+` expansion; it does not reconstruct template spelling |
| EDAG, Rust | the same `String` and `+` operations |
| JSON, DataJS | the evaluated string |

## Examples

```js
export default (...a) => `Hello, ${a[0]} world${a[0] > 1 ? "s" : ""}!`;
```

Called with `1` it returns `"Hello, 1 world!"`; called with `2`, `"Hello, 2 worlds!"`.

## Reference

- ECMA-262: [Template literals](https://tc39.es/ecma262/#sec-template-literals)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Template_literals>
