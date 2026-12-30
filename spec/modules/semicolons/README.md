# Semicolons and Spacing

```js
const a = 1
export default a
```

## Omitting the `;`

Most statements end with a `;`. A `;` may be omitted where JavaScript's automatic
semicolon insertion supplies one.

At the end of the input:

```js
export default 5
```

Before a `}`:

```js
const f = (x) => { return x }
export default f(1);
```

Before a statement that begins on a new line:

```js
const a = 1
export default a;
```

After the `)` that ends a `do…while`, even on the same line:

```js
let i = 0;
do { i += 1 } while (i < 2) export default i;
```

A statement that ends with a block, a loop or a block statement, takes no `;` at
all, so the next statement may follow on the same line:

```js
while (false) {} export default 1;
```

Any other two statements on one line need a `;` between them. One `;` ends one
statement.

```js
const a = 1 export default a;   // error
```

A comment counts by the line it ends on: a line comment ends at a newline, and a
block comment that holds one breaks the line, as JavaScript's `LineTerminator`
rule has it, while one that holds none does not.

Whitespace may precede the `;`, newlines included: a line break before the `;` is
insignificant, exactly as it is in DataJS and JavaScript.

## A Newline Does Not End an Expression

A line break between two tokens reads as a space does, as in JavaScript. A `;` is
inserted only where the parser cannot continue the statement, never at a newline
as such:

| Source | Reads as |
|--------|----------|
| `f`, then `(7)` on the next line | the call `f(7)` |
| `[1]`, then `[0]` on the next line | an index |

A line break is not admitted before `=>`, after `return` or after `throw`
([line terminators](../../lexical/whitespace/README.md)).

## Trivia Between Tokens

Trivia between tokens, whitespace or a comment, is optional:

```js
export default[1];
export default{};
import a from"./a.f.js";
```

Where two words would otherwise lex as one identifier, some trivia is needed:

| Needed after | Since this is one identifier |
|--------------|------------------------------|
| `const` | `const$0` |
| `export` | `exportdefault` |
| `import` | `importa` |
| an import's name, before `from` | `afrom` |

A comment separates as a space does:

```js
const/**/a=1;
import/**/a/**/from/**/"./a.f.js";
```

After `default`, and before an import's string, nothing is needed.

## DataJS Modules

DataJS *requires* the `;` after every statement, a space after `const`, `export`
and `default`, and admits no comment: more than this language asks. So every
DataJS document parses here:

```js
const $0=[1];export default [$0,$0];
```

JavaScript accepts the same module with the same meaning, so the subset law
holds. The compiler writes the `;` after every statement of its `.f.js` output.

## Reference

- ECMA-262: [Automatic Semicolon Insertion](https://tc39.es/ecma262/#sec-automatic-semicolon-insertion)
