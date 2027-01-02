# Semicolons and Spacing

```js
const a = 1
export default a
```

## Omitting the `;`

Semicolons may be omitted where JavaScript's automatic semicolon insertion rules
permit it. Block statements and braced `while`, `for` and `for…of` loops do not
require a terminating semicolon, and neither does a `do…while` after its closing
`)`, so the next statement may follow on the same line:

```js
const f = (x) => { return x }              // before a `}`, and before a new line
let i = 0
do { i += 1 } while (i < 2) const a = f(i) // after `do…while`, on the same line
while (false) {} export default a          // after a block, and at the end of the input
```

Any other two statements on one line need a `;` between them, even when the
first ends with a `}`. One `;` ends one statement.

```js
const a = 1 export default a;          // error
const f = () => {} export default f;   // error
```

A comment counts by the line it ends on: a line comment ends at a newline, and a
block comment that holds one breaks the line, as JavaScript's `LineTerminator`
rule has it, while one that holds none does not.

Whitespace may precede the `;`, newlines included: a line break before the `;` is
insignificant, exactly as it is in DataJS and JavaScript.

## Line Breaks in Expressions

A `;` is inserted only where the parser cannot continue the statement, never at a
line break as such, as in JavaScript. So a line starting with `(` or `[`
continues the preceding expression, when the line before ends with one:

| Source | Reads as |
|--------|----------|
| `f`, then `(7)` on the next line | the call `f(7)` |
| `[1]`, then `[0]` on the next line | an index |

Where a line break does matter is listed in
[where a line break matters](../../lexical/whitespace/README.md#where-a-line-break-matters).

## Trivia Between Tokens

The rules are in
[where trivia is needed](../../lexical/whitespace/README.md#where-trivia-is-needed).
In module statements, trivia is optional before `[`, `{` and an import's string,
and a comment separates as a space does:

```js
import/**/a/**/from"./a.f.js";
const/**/b=[a];
export default{b};
```

Some trivia is needed where two words would read as one identifier:

| Needed after | Since this is one identifier |
|--------------|------------------------------|
| `const` | `const$0` |
| `export` | `exportdefault` |
| `import` | `importa` |
| an import's name, before `from` | `afrom` |

## DataJS Modules

DataJS *requires* the `;` after every statement, a space after `const`, `export`
and `default`, and admits no comment: more than this language asks. So every
DataJS document parses here:

```js
const $0=[1];export default [$0,$0];
```

JavaScript accepts the same module with the same meaning, so the subset law
holds. The compiler's `.f.js` output never relies on automatic semicolon insertion: it
writes a `;` after every statement that needs one, and none after a block, such as
a loop.

## Reference

- ECMA-262: [Automatic Semicolon Insertion](https://tc39.es/ecma262/#sec-automatic-semicolon-insertion)
