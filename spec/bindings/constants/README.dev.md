## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `constants` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — one `const` reached by two names:
`dev` and `prod` are the same object — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `0` and `1`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

### Implementation

The syntax AST retains the written declaration group. Source resolution
expands it into individual declarations before FAST normalization.

### What Is Refused

Errors in both languages (any broken JavaScript program is a broken
FunctionalScript program):

- **A word JavaScript reserves in a module:** `const if = 1;`, `const export = 1;`,
  `const let = 1;`, `const await = 1;`.
- **`eval` and `arguments`,** which strict code may not bind: `const eval = 1;`,
  `(arguments) => 1`.
- **A name declared twice,** imported or constant.
- **A trailing comma** after a declaration list.

Valid JavaScript, refused by design:

- **`undefined`, `NaN` and `Infinity` as names,** although a JavaScript module may
  bind them, so that each denotes its value wherever a value stands.
- **`Array`, `BigInt`, `Boolean`, `Math`, `Number`, `Object`, `String` and
  `encodeURIComponent` as names** (reserved under
  [global names](../../todo/2365-global-names.md); the list is `reservedGlobals` in
  [`fjs/js/keywords`](../../../fjs/js/keywords/module.f.js)).
- **Every other ECMAScript global as a name,** `const Map = 1`, although the
  language admits none of them; the list is `unadmittedGlobals` beside it.
- **`then` as an export's name,** and only there
  ([exporting a value](../../modules/exports/README.md)).
- **A name read before its declaration.** An ordinary function that only refers
  forward to a later declaration is a compile error; only a
  [function group](./README.md#function-groups) refers forward.
- **`var`,** which is not part of the language.

### Links

The reserved global names are listed under
[global names](../../todo/2365-global-names.md). A DataJS document writes shared
values in its [normalized form](../../datajs/README.md#normalized-form).

### Approval

The language designer `sergey-shandar` approved the declaration-list desugaring in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12, and approved function groups in the
[implementation request](https://chatgpt.com/local/6b09bd1d-d70c-83e8-ac35-915adb53201e).
