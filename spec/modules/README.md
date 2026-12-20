# Module Structure

```js
import base from "./base.f.js";    // imports first

const extra = { "debug": true };   // then constants

export default [base, extra];      // optional, at most one, last
```

A module is a sequence of statements.

## Statements

| Statement | Form |
|-----------|------|
| default import | `import name from "./path";` |
| named imports | `import { name, other as local, } from "./path";` |
| combined imports | `import value, { name } from "./path";` |
| JSON import | `import name from "./path.json" with { type: "json" };` |
| constant | `const name = expression;` |
| variable | `let name = expression;` or `let name;` (initially `undefined`) |
| assignment | `name = expression;` |
| call statement | `name(expression);` |
| loop | `while (condition) { statements }` |
| named export | `export const name = expression;` |
| default export | `export default expression;` |
| throw | `throw expression;` |

A statement begins with `import`, `const`, `let`, `while`, `export` or `throw`, or
with the name of an assignment or a call statement. Assignments and call
statements stand wherever a `const` does
([variables](../bindings/variables/README.md),
[call statements](../functions/call-statements/README.md)). More forms land as
the language grows.

## Semicolons

Most statements end with a `;`. A `;` may be omitted where JavaScript's automatic
semicolon insertion supplies one:

- at the end of the input: `export default 5` at the end of a file is that
  module;
- before a `}`;
- before a statement that begins on a new line: `const a = 1`, then
  `export default a` on the next line.

A `while` block ends at its closing `}`, with no following `;`.

A newline is what ends a statement with an omitted `;`, so two statements on one
line need the `;` between them, as in JavaScript. One `;` ends one statement.

A comment counts by the line it ends on: a line comment ends at a newline, and a
block comment that holds one breaks the line, as JavaScript's `LineTerminator`
rule has it, while one that holds none does not.

Whitespace may precede the `;`, newlines included: a line break before the `;` is
insignificant, exactly as it is in DataJS and JavaScript.

### A Newline Does Not End an Expression

A line break between two tokens reads as a space does, as in JavaScript. A `;` is
inserted only where the parser cannot continue the statement, never at a newline
as such:

| Source | Reads as |
|--------|----------|
| `f`, then `(7)` on the next line | the call `f(7)` |
| `[1]`, then `[0]` on the next line | an index |

A line break is not admitted before `=>`, after `return` or after `throw`
([line terminators](../lexical/whitespace/README.md)).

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

## Loops

A plain [`while` loop](../control-flow/loops/README.md) runs at its written
position during module initialization. It can stand before or between named
exports. Each exported constant keeps the value established by its declaration:

```js
let value = 0;
export const before = value;
while (value < 3) {
    value = value + 1;
}
export const after = value;
export default [before, after];
```

This exports `before` as `0`, `after` as `3`, and the default as `[0, 3]`.

- Loop-local declarations remain local.
- The ordinary variable and capture rules apply to module bindings, including
  writes in unreachable loops.
- A failed initializer, condition or body fails module loading; following
  declarations and exports do not run.
- Imports keep their loading rules.
- The default export or terminal throw still ends the module.

An initializer runs at its declaration even if only a later export reads its
value, and it cannot be deferred past a loop that never finishes. Likewise, an
earlier loop executes before a later initializer or loop condition can fail,
regardless of the order in which exports read their results.

## A Module That Ends in `throw`

JavaScript accepts `throw` at the top level of a module, and
[a module is a function](#a-module-is-a-function), so a block's rule
([functions](../functions/README.md)) is the module's. After its imports and every
`const`, exported or not, `throw expression;` may stand where `export default`
would: in place of it, not beside it, and nothing follows it.

Such a module fails at every load and exports nothing:

- a module that imports it fails to load too, as one importing a module that
  reads `null.x` at load does;
- the graph outputs write it, as they write a module holding
  `const c = null.x;`, since they evaluate none of it;
- the value outputs evaluate it, and fail as they fail on that module
  ([output](../command-line/output/README.md)).

## A Module Is a Function

A module is one function, and the compiler reads it that way:

| Module | Function |
|--------|----------|
| its imports | its parameters, in source order |
| its constants | the constants of its body |
| the object of its exports ([exporting a value](exports/README.md)) | what it returns; `export default` is that object's `default` member |
| a module that ends in `throw` | a function whose body ends in `throw`: it returns nothing and fails |

So a module's imports and constants are one scope, as a function's parameters
and body constants are: one namespace, each name bound once, and a name used only
after it is declared.

### In the EDAG

Before linking, a module's graph reads import `i` from its arguments:

| Import | EDAG |
|--------|------|
| the module slot | `['.', ['args'], i]` |
| a binding, selecting its export from the slot | `['.', ['.', ['args'], i], name]`, where `name` is `default` for a default import |
| an empty import list, which binds no name | the bare slot |

Linking replaces each import with the export it selects from the module that
import resolves to, applying the module to its imports, so the linked program has
no parameter left. Two imports of one module identity are one application,
shared, as [importing](imports/README.md) requires.

## Pages

- [Exporting a Value](./exports/README.md)
- [Importing Other Modules](./imports/README.md)

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export>
