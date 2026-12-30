# Importing Other Modules

```js
import a from "./a.f.js";
import { add, subtract as sub, } from "./math.f.js";
import { default as config } from "./config.f.js";
import d, { value as v } from "./mixed.f.js";
import {} from "./checked.f.js";
```

An `import` statement selects exports from another module's complete export
object. The exported name selects the property; an alias changes only its local
binding. Named-only modules need no default export.

## Selecting an Export

- The selected export must exist, even when its binding is unused.
- A present export whose value is `undefined` is valid.
- A selection reads an own property of the export object, so a built-in
  prototype's name selects an export like any other:

  ```js
  import { __proto__ as p, constructor as c } from "./dep.f.js";
  ```

  This binds the dependency's own exports of those names.
  [Property access](../../property-access/built-in-names/README.md) refuses these
  names as keys; a selection is not an access, and no output writes it as one.

## Import Lists

- Named lists admit aliases, trailing commas, `default as name`, and an empty
  list.
- A default binding may precede a named list.
- Exported names are identifier names; a reserved word such as `default` needs a
  valid local alias.

## Evaluation

- An empty list still loads and evaluates the dependency.
- Unused imports and unselected export initializers keep their required
  evaluation and failures.
- Within one program load, imports that resolve to the same module identity
  share its evaluation and exported value.
- Distinct module identities stay distinct even when they load the same file;
  loading paths are not cache keys.

## Local Bindings

A local binding is a name under the [rule](../../bindings/constants/README.md) a
`const` follows, so `import from from "./f.f.js"` is a binding named `from`.

It cannot duplicate another import or a module constant: both are names of the one
module function ([a module is a function](../module-function/README.md)).
Every `import` comes before every `const` ([module structure](../README.md)).

## Specifiers

The module specifier is a [string literal](../../values/strings/README.md),
resolved by the declared host environment's module-resolution rules:

| Specifier | Resolves |
|-----------|----------|
| relative | against the importing module's identity |
| bare | by the host's package or import-map rules; not supported yet by `fjs compile` |

### The Node Host Profile

The Node runner is the current supported host profile:

- admitted file imports resolve against the importing file URL;
- symlinks are canonicalized, and modules are reused by the resulting file URL
  identity;
- imports use portable URL-path spellings beginning with `./`, `../` or `/`, a
  module of an installed package included:
  `./node_modules/functionalscript/fjs/types/ref_map/module.f.js`;
- encoded filename characters such as `%23` still work.

This is the default Node file-module profile.

### Module Format

The profile covers a module's resolution and identity, not yet its format. An
import without the attribute is read by the module parser whatever the file it
resolves to is called, as a root input is
([file types](../../command-line/file-types/README.md)):

| Extension | Read as |
|-----------|---------|
| `.f.js`, `.js`, `.mjs`, `.data.js`, `.ts`, `.cjs`, `.txt`, none | a module |
| `.json` | JSON, with the attribute ([below](#json-imports)) |

Node takes the format from the extension instead: it refuses `.txt` and loads
`.cjs` as CommonJS, where `export` is a syntax error. So a module importing either
compiles, although Node would not load it.

## JSON Imports

```js
import a from "./a.json" with { type: "json" };
```

A JSON document has only a `default` export, and the import denotes the value
`JSON.parse` gives it.

- A default binding and `{ default as name }` both select it; its object keys
  are not named exports.
- The attribute is `with { type: "json" }`, spelled as JavaScript spells it: the
  key `type`, an identifier name, and the string `"json"`, in braces after the
  path.
- The value is a [string](../../values/strings/README.md) like any other, so
  `type: 'json'` is the same attribute.
- The attribute declares the file's language and never reinterprets the file, so
  it agrees with the extension of the file the import resolves to.
- That extension is the resolved file's, not the specifier's. Under the Node
  profile a symlink's target decides, as it does in Node:

  | Specifier | Links to | Attribute |
  |-----------|----------|-----------|
  | `"./alias.f.js"` | `data.json` | needed |
  | `"./mod.json"` | `m.f.js` | not written |

- The document is read by the JSON reader, as a `.json` input is
  ([JSON input](../../command-line/json-input/README.md)): a `.json` file is JSON
  and nothing more.

### Not Supported Yet

- Namespace imports, string-literal export names, bare side-effect imports, and
  re-exports.
- From JavaScript's attribute syntax: the key written as a string,
  `with { "type": "json" }`; a trailing comma after the pair; and `with {}` on an
  import that is not JSON.
- `"json"` is the one type ECMAScript defines; `"text"` and `"bytes"` are
  proposals, waiting on their standardization.

## Outputs

`fjs compile` resolves imports and inlines them, so its output is one
self-contained file that imports nothing.

See
<https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import#default_import>.

## Reference

- ECMA-262: [Imports](https://tc39.es/ecma262/#sec-imports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import>
