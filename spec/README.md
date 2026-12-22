# FunctionalScript Language

FunctionalScript is a purely functional subset of JavaScript. Every
FunctionalScript module is a valid JavaScript ES module, and runs as one: `node`,
`deno`, `bun` or a browser parses a `.f.js` file with no preprocessing. Code the
compiler accepts has no side effects, and a successful run gives the same result
as JavaScript ([principles](./principles/README.md)).

Its values are JSON's, extended with shared values, `undefined`, `bigint`, `NaN`,
the infinities, and functions.

This document specifies the language the compiler accepts **today**: a module is
FunctionalScript exactly when

```sh
fjs compile <input> <output>
```

compiles it to a supported output. Source admission, program evaluation and
output serialization are separate steps: the parser may accept a program whose
evaluation fails, or whose result a particular output cannot represent.

The compiler accepts values ([supported value types](./values/README.md)),
the [constants](./bindings/constants/README.md),
[variables](./bindings/variables/README.md) and
[imports](./modules/imports/README.md) that name them,
[property access](./property-access/README.md), [operators](./operators/README.md),
the [`Number`, `String`, `Boolean` and `BigInt` conversions](./conversions/README.md),
[template literals](./values/template-literals/README.md),
[functions](./functions/README.md) with their calls,
[control flow](./control-flow/README.md) and the
[built-ins](./built-ins/README.md), and this document specifies all of them. The
outputs differ in what they can write, so one module may compile to one output
and be refused by another ([output](./command-line/output/README.md)).

**DataJS** is a much narrower interchange format this language contains: JSON
with two extensions — values may be shared, so a document denotes a DAG rather
than a tree, and the leaf set gains `undefined`, `bigint`, `NaN` and the
infinities — and with a `;` **required** after every statement, `export default`
included (where a module here may omit one JavaScript inserts), no `import`, no
comments, no identifier keys and no trailing commas. The language this document
describes is wider, and holds functions besides. The compiler bridges the two:
to a `.data.js` output, `fjs compile` evaluates the module and writes its
default export through DataJS's own writer. Functions, calls and operators may
compute that data; a function remaining in the selected result cannot be written
as DataJS or JSON ([output](./command-line/output/README.md)).

## Contents

The specification is a tree of small pages, one per feature. Each page says
what is accepted and cites the ECMAScript section it narrows. Pages that have example programs show them with the compiler's real
output.

- [Principles](./principles/README.md): compatibility, purity, failure
- [Lexical grammar](./lexical/README.md): [Whitespace and line terminators](./lexical/whitespace/README.md), [Comments](./lexical/comments/README.md), [Identifiers](./lexical/identifiers/README.md), [String escapes and quotes](./lexical/string-escapes/README.md)
- [Values](./values/README.md): [Numbers](./values/numbers/README.md), [Bigints](./values/bigints/README.md), [Strings](./values/strings/README.md), [Template Literals](./values/template-literals/README.md), [Arrays](./values/arrays/README.md), [Objects](./values/objects/README.md)
- [Modules](./modules/README.md): [Module Statements](./modules/statements/README.md), [Semicolons and Spacing](./modules/semicolons/README.md), [Exporting a Value](./modules/exports/README.md), [Importing Other Modules](./modules/imports/README.md), [Module-Level Loops](./modules/loops/README.md), [A Module Is a Function](./modules/module-function/README.md)
- [Bindings](./bindings/README.md): [Shared Values, Constants](./bindings/constants/README.md), [Variables](./bindings/variables/README.md), [Destructuring](./bindings/destructuring/README.md)
- [Operators](./operators/README.md): [Precedence and Associativity](./operators/precedence/README.md), [Grouping](./operators/grouping/README.md), [Operand Conversions](./operators/conversions/README.md), [Unary Plus](./operators/unary-plus/README.md), [Logical Not](./operators/logical-not/README.md), [`typeof`](./operators/typeof/README.md), [Operators on `bigint`](./operators/bigint/README.md), [Lazy Operators](./operators/lazy/README.md), [The Anchoring Rule](./operators/anchoring/README.md), [Functions as Operands](./operators/function-operands/README.md), [Comma](./operators/comma/README.md), [`instanceof`](./operators/instanceof/README.md), [`in`](./operators/in/README.md), [Operators in the Outputs](./operators/output/README.md)
- [Conversions](./conversions/README.md): [BigInt Conversion](./conversions/bigint/README.md), [Boolean Conversion](./conversions/boolean/README.md), [Number Conversion](./conversions/number/README.md), [String Conversion](./conversions/string/README.md)
- [Property access](./property-access/README.md): [Constant Keys](./property-access/constant-keys/README.md), [Computed Keys](./property-access/computed-keys/README.md), [Built-in Names: Reads and Calls](./property-access/built-in-names/README.md), [Optional Chaining](./property-access/optional-chaining/README.md), [Reading an Entry at Run Time](./property-access/entries/README.md)
- [Functions](./functions/README.md): [Parameters](./functions/parameters/README.md), [Captures and Self Recursion](./functions/captures/README.md), [Names and Identity](./functions/names-and-identity/README.md), [Calls](./functions/calls/README.md), [Call Statements](./functions/call-statements/README.md), [Function Outputs](./functions/function-outputs/README.md), [Function Fallthrough](./functions/body-end/README.md), [Unreachable Statements](./functions/unreachable/README.md)
- [Control flow](./control-flow/README.md): [Standalone Lexical Blocks](./control-flow/blocks/README.md), [Bodies and Guards](./control-flow/guards/README.md), [Loops](./control-flow/loops/README.md), [Switch](./control-flow/switch/README.md)
- [Built-ins](./built-ins/README.md): [Built-in Member Functions](./built-ins/member-functions/README.md), [Built-in Static Functions](./built-ins/static-functions/README.md), [Finding a Reference](./built-ins/reference-map/README.md)
- [Command line](./command-line/README.md): [Checking Every `.f.js`](./command-line/checking/README.md), [Source Text](./command-line/source-text/README.md), [File Types](./command-line/file-types/README.md), [JSON Input](./command-line/json-input/README.md), [Output](./command-line/output/README.md)

## Implemented Features

| Chapter | Supported today |
| --- | --- |
| [Lexical grammar](./lexical/README.md) | Spaces, tabs, LF and CR; line and block comments; ASCII identifiers, with reserved words allowed as keys and property names; JSON string escapes in double quotes, plus `\'`, `\xHH` and `\v` in single quotes; braced `\u{…}` escapes |
| [Values](./values/README.md) | JSON values, `undefined`, `NaN`, infinities and arbitrary-width bigints; decimal, hexadecimal, binary and octal integers; numeric separators; single- and double-quoted strings; untagged template literals; dense arrays, object literals, shorthand members, string and number literal keys, computed keys, trailing commas, array and object spread |
| [Modules](./modules/README.md) | Default, named and combined imports; JSON import attributes; local and exported `const`, `let` and assignments; call statements; module-level loops and blocks; named and default exports; terminal `throw` |
| [Bindings](./bindings/README.md) | `const` and `let`; object and array destructuring with rest and defaults; compound and logical assignments |
| [Operators](./operators/README.md) | Grouping; arithmetic, strict comparison, bitwise and lazy operators; `?:`, unary `+` and `-`, `!`, `typeof`, `instanceof Array`, `in`, the comma operator |
| [Conversions](./conversions/README.md) | `Number(...)`, `String(...)`, `Boolean(...)` and `BigInt(...)` |
| [Property access](./property-access/README.md) | Own-property reads with identifier, string and number literal keys; computed keys through `Number(...)` or unary `+`; optional reads and calls; the `entry` and `hasEntry` helpers |
| [Functions](./functions/README.md) | Arrow functions, 0–16 fixed parameters with defaults, optional rest, closures, self recursion and function groups, body constants, `let` variables and assignments, `return`, `throw`, ordinary and method calls, call statements; call spread |
| [Control flow](./control-flow/README.md) | Terminating `if` guards and `if`/`else` that join back into the body; `while`, `do…while`, classic `for` and `for…of` loops over any number of variables, with `break` and `continue`; `switch`; standalone blocks |
| [Built-ins](./built-ins/README.md) | Pure array, string and numeric member functions, including callbacks and function text ([member functions](./built-ins/member-functions/README.md)); `Object.is`, `entries`, `keys`, `values` and `fromEntries`, the `Number` predicates and its four constants (`MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER`, `MAX_VALUE`, `MIN_VALUE`), twelve `Math` functions, `String.fromCharCode` and `encodeURIComponent` ([static functions](./built-ins/static-functions/README.md)); the reference map, `empty`, which finds a reference in `O(log n)` ([reference map](./built-ins/reference-map/README.md)) |
| [Command line](./command-line/README.md) | JSON/DataJS evaluation; FunctionalScript, EDAG and Rust graph output; import linking and the authored `.f.js` check |

The pages in the contents give the restrictions and executor-specific limits for
each feature. This overview records compiler support. TypeScript-only syntax,
mutation of a value's contents, classes and general forward references remain
outside the implemented language.
