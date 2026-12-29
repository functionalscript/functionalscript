# Shared Values, Constants

```js
const port = 8080;
const server = { "port": port, "host": "localhost" };
export default { "dev": server, "prod": server };
```

A `const` statement names a value so that it can be *used more than once*. It is
what makes a module denote a **graph** rather than a tree, and it is the main
thing FunctionalScript data has that JSON data does not.

## Why Sharing Matters

JSON can only represent a tree, so a value used twice is written twice. Two
copies are not one shared value:

- they take twice the space;
- they drift apart when only one is edited;
- a reader that loads them gets two objects where the author meant one.

The usual answers, an id/reference convention or a `$ref` pointer, need a bespoke
format and a bespoke resolver on both sides. What they load still has a different
shape from the object graph the author had in mind.

In FunctionalScript the sharing *is* the language: `const` and `import` are how a
value gets more than one reference, and a JavaScript engine loading the module
rebuilds exactly the graph that was written.

## Declarations

A `const` declaration always has an initializer. A statement may hold several
declarations separated by commas:

```js
const a = [1], b = a;
export default a === b; // true
```

This lowers to `const a = [1]; const b = a;` in the same lexical scope.

- Initializers run from left to right and may read earlier bindings.
- Each target may be a destructuring pattern
  ([destructuring](../destructuring/README.md)).
- Named exports use the same declaration list.
- `let` declares a variable, a name an assignment may rebind
  ([variables](../variables/README.md)).

### Not Supported Yet

`let` declaration lists and classic `for` header lists.

## Names

A name is an [identifier](../../lexical/identifiers/README.md). One rule says which
identifiers a binding may take, for every kind of binding: a `const`, a body
`const`, a parameter (fixed or rest), and an import's local name.

- **Any word JavaScript lets a module bind**, except the words below, which always
  mean the built-in.
- **`undefined`, `NaN` and `Infinity`** denote their values wherever a value stands
  ([numbers](../../values/numbers/README.md)).
- **Eight global names** stand only in their built-in places:

  | Word | Stands as |
  |------|-----------|
  | `Array` | [instance checks](../../operators/instanceof/README.md) |
  | `BigInt` | the [BigInt conversion](../../conversions/bigint/README.md) |
  | `Boolean` | the [boolean conversion](../../conversions/boolean/README.md) |
  | `Number` | the [number conversion](../../conversions/number/README.md), and a namespace of [static functions](../../built-ins/static-functions/README.md) |
  | `String` | the [string conversion](../../conversions/string/README.md), and the namespace of `String.fromCharCode` |
  | `Object` | a namespace of [static functions](../../built-ins/static-functions/README.md) |
  | `Math` | a namespace of [static functions](../../built-ins/static-functions/README.md) |
  | `encodeURIComponent` | the global [function](../../built-ins/static-functions/README.md#uri-component-encoding) |

- **Every other name JavaScript defines globally**, such as `Map`, `Date`,
  `Promise`, `JSON`, `Error` or `isFinite`, is left unbound, so the word never
  means anything but the built-in. A member keeps its name under another one:
  `const { isFinite: finite } = Number`. The list is closed:
  a global added by an edition after ECMAScript 2027 is an ordinary name.
  `escape` and `unescape`, and what a host adds, `console` or `process`, are
  ordinary names too.
- **A word that is a keyword only in some position** is an ordinary name, as in
  JavaScript: `async`, `of`, `get`, `set`, `from`, `as`, and also `type` and
  `then`. `(from, then) => [from, then]` is a function.
- **A key or a property name is not a binding**, so the rule does not reach it:
  `{ if: 1 }` and `a.default` are a key and an access, as in JavaScript.

## Order and Scope

- A name is declared before it is read. Consecutive function constants that refer
  to one another can form a [function group](#function-groups).
- Imported and constant names share one namespace, the module function's
  ([a module is a function](../../modules/README.md)), so
  each name is declared once.
- Every ordinary or exported `const`, and every `let`, comes after every `import`
  and before `export default`, when present
  ([module structure](../../modules/README.md)).

## Evaluation

Every `const` is evaluated as its own statement, whether or not anything reads it:

| Where | When |
|-------|------|
| a module's | when the module loads |
| a function body's ([functions](../../functions/README.md)) | at every call |

So its failure is the module's or the call's, as in JavaScript:

```js
const c = null.x;
export default 1; // throws at load
```

- The [failure contract](../../principles/failure/README.md) says
  what an implementation may reorder around it.
- The FunctionalScript and EDAG outputs keep what such a `const` computes.
- The value outputs, which write only the value, still evaluate it and fail the
  module when it fails ([output](../../command-line/output/README.md)).

## What the Compiler Shares

Sharing is a property of the *value*, not of the name, so what the compiler
preserves is what the graph actually shares. A DataJS document writes it in
normalized form:

- a `const` referenced once is inlined into its single use;
- an object or an array referenced more than once is emitted as a `const`,
  whether the source named it or not;
- a primitive is written inline wherever it is read, however many times, even
  when a `const` or an import names it, since a primitive has no identity for a
  second reference to share;
- objects and arrays are shared by identity, so two separately written objects
  with equal contents stay two objects.

| Source | FunctionalScript | DataJS | JSON |
|--------|------------------|--------|------|
| `const a = { "x": 1 }; const b = [a, a]; export default [b, b, a];` | `const $0={"x":1};const $1=[$0,$0];export default [$1,$1,$0];` | the same | `[[{"x":1},{"x":1}],[{"x":1},{"x":1}],{"x":1}]` |
| `const s = "str"; export default [s, s];` | the string written twice | the string written twice | the string written twice |
| `const f = () => 1; export default [f, f];` | `const $0=()=>1;export default [$0,$0];` | none: no function value | none: no function value |

JSON is a tree, so it writes the node where each reference reaches it. A function
has identity as an object does ([functions](../../functions/README.md)), so a
FunctionalScript document shares one the same way; DataJS and JSON have no
function value ([function outputs](../../functions/function-outputs/README.md)).

Not every FunctionalScript document is in normalized form: a module with a named
export, among others, gives what it computes more names than normalized form does
([output](../../command-line/output/README.md)).

See
<https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/const>.

## Examples

This page's example is a function of one number — one `const` reached by two names: `dev` and `prod` are the same object.

```js
const port = 8080;
const server = { "port": port, "host": "localhost" };
const config = { "dev": server, "prod": server };
export default (...a) => [config.dev === config.prod, config.prod.port + a[0], config.dev.host];
```

Called with `0` it returns `[true, 8080, "localhost"]`; called with `1`, `[true, 8081, "localhost"]`.

## Function Groups

Consecutive named `const` functions that depend on one another form one
definition, at module scope and inside a function body:

```js
const even = n => n === 0 ? true : odd(n - 1);
const odd = n => n === 0 ? false : even(n - 1);
export default even(4);
```

- The group is available after its last declaration.
- A call, a value declaration or an unrelated function between its members
  interrupts the definition.
- Every member reads the group's shared captures.
- Returning a sibling gives the same function as reading that sibling's binding:
  with `const a = () => b; const b = () => a;`, both `a() === b` and `b() === a`
  are true.
- Functions of separately written identical definitions may compare equal or
  distinct.

## Reference

- ECMA-262: [Let and const declarations](https://tc39.es/ecma262/#sec-let-and-const-declarations)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/const>
