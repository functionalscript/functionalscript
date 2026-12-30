# Output

```sh
fjs compile input.f.js output.data.js   # DataJS, a JavaScript module
fjs compile input.f.js output.js        # FunctionalScript
fjs compile input.f.js output.json      # JSON
```

An output is the language its extension declares, matched by the longest suffix
first, and case-sensitively.

## Output Names

| Suffix | Output | Is |
|--------|--------|----|
| `.json` | JSON | a **tree** |
| `.data.js`, `.data.mjs` | DataJS | a **graph** of values |
| any other `.js` or `.mjs`, `.f.js` and `.f.mjs` included | FunctionalScript | a graph of values *and functions* |
| `.edag.data.js`, `.edag.data.mjs` | the program's EDAG | a compiler artifact |
| `.rs` | a generated Rust module, which nanvm-lib runs | a compiler artifact |

- An `.mjs` name asks for the writer its `.js` twin does, for a file that must
  load as an ES module whatever the enclosing package's `"type"` field says.
- The JavaScript names are nested, not disjoint: a DataJS document is a
  FunctionalScript module, so the narrower name asks for the narrower writer, the
  one that refuses a function.
- The EDAG and Rust outputs are not documents of this language; they are
  `fjs/compiler`'s to describe.
- A name ending in none of the eight suffixes, such as `.ts`, `.JSON` or a name
  with no extension, declares no output, and is refused before the input is read,
  rather than written in a language the name does not declare.

## Evaluation and Projection

| Kind | Outputs | Does |
|------|---------|------|
| **value outputs** | `.json`, `.data.js` | evaluate the program and write the data it computes |
| **code outputs** | `.js`, `.rs` | evaluate the program too, and write its value with its functions |
| **graph output** | `.edag.data.js` | write the program's graph, and evaluate none of it |

|Program or selected result|`.json`|`.data.js`|`.js`|`.rs`|`.edag.data.js`|
|----------------|-------|----------|-----|-----|---------------|
|a function in selected data|refused|refused|written|written|written|
|a function used to compute data|computed|computed|computed|computed|written|
|a reached initialization failure|refused|refused|written as the program|written as the program|written|
|a call or any admitted operator|computed|computed|computed|computed|written|
|an object or array reached twice|written twice|a `const`|a `const`|a shared value|a shared node|
|a `bigint`|refused|written|written|written|written|

### Evaluating Outputs

An evaluating output runs the program through the Memo EDAG interpreter, which
computes calls and coercions:

| Source | Output |
|--------|--------|
| `const f = x => x + 2; export default f(3);` | `5` as JSON; `export default 5;` as DataJS and as FunctionalScript |
| `export default [1, 2].map(x => x + 1);` | `[2,3]` as JSON |

- An evaluated function, one nested in a selected array or object included, is
  refused by both data formats with
  ``a function cannot be written as data; export data only, or compile to `.js` to keep functions``, and written
  by both code outputs.
- A value output reports an initialization failure against its source module.

### A Code Output Is the Module Initialized

Nothing of the module's initialization is left in it:

- every `const` is the value it was given;
- a definition the exports do not reach is not written;
- what a function computes the same way in every call is computed as well: a part
  of its body that reads none of its arguments is evaluated once, when the module
  is compiled, and the function holds the result.

| Source | Written |
|--------|---------|
| `const table = n => [n, n * n]; export const at = i => table(3)[Number(i)];` | `const $0=[3,9];export const at=($1)=>$0[Number($1)];` |

Two calls of such a function can answer one array or object where the program as
written made two; which is the executor's to choose.

A part of a function that fails when it is evaluated ahead, or does not end within
the compiler's count of steps, stays in the function as written.

### A Module That Fails Is Written as Its Failure

A failed initialization is as much computed as a value is: the code output is a
`throw` of what the module failed with, and nothing else of the program.

| Source | Written |
|--------|---------|
| `const a = []; throw "boom";` | `throw "boom";` |
| a module that imports it | `throw "boom";`, since it fails with what its import throws |
| `export default null.x;`, a failure the language makes itself | `throw undefined;` ([failures](../../principles/failure/README.md)) |

In Rust the module answers `Err` of that value.

Nothing else is written in place of a code output:

- a module the compiler cannot read is the input's error;
- a value the writer has no spelling for is the output's, reported against the
  output file with the writer's reason.

### The Program's Graph

The EDAG output is the program as written, and a caller of the compiler can ask
for a code output of that graph in place of the value.

- The FunctionalScript writer spells calls and every admitted operator.
- The EDAG output keeps their nodes, folding unary `-` where its operand lowers to
  a number or a `bigint` ([numbers](../../values/numbers/README.md)).
- The Rust output emits the native implementation of those nodes.
- All executors evaluate a lazy operand or conditional arm only where JavaScript
  does, so an unreached `1n / 0n` never throws.

### Compiler Limits

- Source and Rust writers can still refuse a graph they cannot reconstruct within
  their output profile; recognizing a node does not guarantee every sharing or
  capture arrangement has a source spelling.
- Deep container, function and conversion nesting can exhaust the host call stack
  during compilation. Parsing and lowering a long `Number`/`String` conversion
  chain, in particular, can succeed before source serialization overflows. These
  are compiler resource limits, not fixed language depth limits.
- A module whose initialization overflows the host's stack, or does not end, stops
  every evaluating output, a code output included.

### Rust Literals

- A `bigint` of any size: a literal within `i64` as one number, a larger one as its
  sign and `u64` words.
- A string holding a lone surrogate, which no Rust `&str` can hold, as its UTF-16
  code units.
- A literal Rust has no spelling for is refused, naming the output and writing
  nothing; none is left among the primitives.

### What the Value Outputs Select

For a FunctionalScript input, JSON and DataJS output serialize the module
result's `default` property. Selecting it does not narrow what they evaluate:

1. A value output evaluates the whole program: every `const`, exported or not, of
   the input and of every module it loads, one an `import {}` loads included.
2. A required failure anywhere prevents output.
3. Only after initialization succeeds is the default export selected and
   converted to data.

| Source | Output |
|--------|--------|
| `export const g = () => 1; export default 5;` | `5` as JSON: unselected function exports and local functions are allowed |
| `const f = (a, b) => 1; export default [f.length];` | `[2]` |
| a named-only root | `undefined`: DataJS writes `export default undefined;`, while JSON refuses `undefined` |

| Output | Writes |
|--------|--------|
| FunctionalScript | each named export as `export const`, and `export default` last when present; dependencies and shared values declared before use; recompilation adds no further wrapper |
| EDAG, Rust | the complete export object |

| Input | Its value |
|-------|-----------|
| a direct `.json` input | the document, without projection, even when it holds a property named `default` |
| imported JSON | `{ default: document }` at the module boundary, from which a default import selects the document |

## Serialization Rules

### DataJS

A DataJS document is written in normalized form:

- one line;
- an object or array referenced more than once hoisted into a `const` named `$0`,
  `$1`, … in post-order, so it stays shared
  ([shared values](../../bindings/constants/README.md));
- a primitive written inline wherever it is read, however often, since sharing
  one is not observable.

Every function-free selected value has a DataJS document, shared nodes, `bigint`,
`undefined`, `NaN` and the infinities included.

### JSON

JSON is a tree, and a JSON document carries no identity: every object and array in
it is a fresh one when it is read. So an object or array the value reaches along
more than one reference (through a `const`, an import or a property access) is
written where each reference reaches it, as `JSON.stringify` writes it:
`const o = {}; export default [o, o];` is `[{},{}]`, the one tree the value has.

The compiler refuses what JSON cannot spell, rather than write a file that reads
back as a different value, naming the output file and writing nothing:

- `bigint`, refused even though its digits are JSON, since `1` reads back as the
  *number* `1`;
- `undefined`, `NaN`, `Infinity` and `-Infinity`, which JSON has no word for.

A JSON document is written as `JSON.stringify` writes the value: one line, no
whitespace and no trailing newline, members in the value's order (below), and
numbers and strings spelled by the normalized form's rules. The one departure is
`-0`, written `-0` where `JSON.stringify` writes `0`. A `.json` input compiled to
`.json` is written the same way, its whitespace and escapes normalized.

### FunctionalScript

A FunctionalScript document is written from the module's value, with its
functions, which is what DataJS and JSON have no spelling for:

| Source `const a = { b: 1 }; export default a.b;` | Written |
|--------------------------------------------------|---------|
| as the value | `export default 1;`, as in DataJS |
| as the program's graph (above) | `export default {"b":1}.b;` |

The two agree on a normalized DataJS document, which computes nothing: every one of
them is a fixed point of both.

`fjs compile` writes the value. The subsections below, generated names aside, describe the
graph text, which a caller of the compiler asks for;
`fjs compile` writes `const a = 1 + 2; const b = 1 + 2; export default [a, a, b];`
as `export default [3,3,3];`.

#### A Module Whose Only Export Is `default`

It is written in the same normalized form, unless a module it loads holds a
`const` or an import nothing reads.

- A node referenced more than once is hoisted, whatever it is: an object, a
  function, an access, an operation.
- A node referenced once is written where it stands. So
  `const a = 1 + 2; const b = 1 + 2; export default [a, a, b];` is
  `const $0=1+2;export default [$0,$0,1+2];`: the text shares what the graph
  shares, and two equal nodes are two.
- The one exception is a node that mints nothing and that two lazy operands reach
  with no eager path, a loop's condition and block among them: no block holds both
  uses, so it is written in each, two equal nodes, and the one value.
- A `const` the value never reaches stays a statement, since loading the module
  evaluates it.

#### Any Other Module

A module with a named export, or one loading such a module, gives every array,
object, function, access and operation outside a function body a `const` of its
own, however many references reach it, in graph order with dependencies first.

- A function body is written in the normalized form above: a node it shares is a
  `const` of its block, and the rest stands in place.
- Only a leaf stays inline, and `undefined` is not one there: it lowers to the
  node `["undefined"]`, so it gets a `const` as a node does.
- Each export names its value's `const` or holds its leaf.

| Source | Written |
|--------|---------|
| `export const a = 1; export default x => { const t = x + 1; return t * t; };` | `const $0=($1)=>{const $2=$1+1;return $2*$2;};export const a=1;export default $0;` |
| `export const a = 1; export default undefined;` | `const $0=undefined;export const a=1;export default $0;` |
| `const once = [1]; export const b = [once]; export default 3;` | `const $0=[1];const $1=[$0];export const b=$1;export default 3;` |

#### Generated Names

The generated names use one `$n` counter across constants and parameters in every
scope, allocated in declaration order. An export named `$n` reserves that number,
which the counter skips; the prefix always stays `$`.

#### Accesses, Operators and Calls

The writer spells a property access, every operator the language has
([operators](../../operators/README.md)) and every call.

- A number or a function that is an access's base or a callee takes a `const`, and
  so does a callee that is an access: `a.b(c)` and `(a.b)(c)` are both the method
  call.
- The front end inlines a function written at the call only when the call has no
  arguments, the function has zero fixed parameters, and its body does not read its
  own rest array ([bodies and guards](../../control-flow/guards/README.md)).
- The writer hoists function callees when keeping a call node, so reading its
  output does not inline that call away.

#### Accesses in the Graph Text

An access is written from its constant key
([constant keys](../../property-access/constant-keys/README.md)). With the object
named `$0`:

| Source | Written |
|--------|---------|
| `a["if"]`, `a['c']`: a string key that is an [identifier](../../lexical/identifiers/README.md), a reserved word included | `$0.if`, `$0.c` |
| `a["a-b"]`, `a["é"]`, `a["1"]`: any other string key | bracketed, as a normalized string |
| `a[1e21]`: a number key | `$0[1e+21]`, a number in brackets, in normalized spelling |

So `a["0"]` and `a[0]` keep their own spellings.

- A number, a `bigint` or a function an access is taken on is named first rather
  than written in place: `1 .x` is `const $0=1;export default $0.x;`, and so is
  `(-1).x`, whose `-1` folds to a number.
- An operator's text under an access stands in a group: `(-[1])[0]` and
  `(1 + 2).x` come back as `(-[1])[0]` and `(1+2).x`.

### Property Order

| Output | Order |
|--------|-------|
| a value, in any output | JavaScript's own-property order: array-index keys first, a repeated key keeping its first position and its last value |
| the graph text | the order the *literal* carries them, its members being the graph's |

`{b:1,"0":2,a:3,b:4}` stays as written in the graph text, and is
`{"0":2,"b":4,"a":3}` as a value. A member a later duplicate shadows is in the graph
and not in the value, so `const x = []; export default {a: x, a: 1};` writes that
`[]` in the graph text and nowhere else.

### `__proto__`

A `__proto__` key is written as `["__proto__"]:` in a DataJS or FunctionalScript
document, and as `"__proto__":` in JSON
([the `__proto__` key](../../values/objects/README.md#the-__proto__-key)).

### Special Numbers

`NaN`, `Infinity` and `-Infinity` (a literal, or a number that overflowed to
infinity) are written as those words in a DataJS or FunctionalScript document, and
`-0` as `-0` in every format.
