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
binding. Modules with only named exports do not require a default export.

## Selecting an Export

- The selected export must exist, even when its binding is unused.
- A present export whose value is `undefined` is valid.
- Imports select only the dependency's own exports. Names such as `__proto__` and
  `constructor` can be imported like any other exported name:

  ```js
  import { __proto__ as p, constructor as c } from "./dep.f.js";
  ```

  The [property access](../../property-access/built-in-names/README.md)
  restrictions on these names do not apply to import statements.

## Import Lists

| Supported form | Example |
|----------------|---------|
| Named imports | `import { a, b } from "./dep.f.js";` |
| Aliases | `import { a as b } from "./dep.f.js";` |
| Trailing comma | `import { a, } from "./dep.f.js";` |
| Default as named import | `import { default as a } from "./dep.f.js";` |
| Empty import list | `import {} from "./dep.f.js";` |
| Combined imports | `import a, { b } from "./dep.f.js";` |

When an exported name is not a valid local binding name, it must be imported
using an alias, as `default` is: `import { default as a }`.

## Evaluation

- An imported module is evaluated even if no exports are selected or used.
- All its initializers are evaluated, including those of exports that are not
  imported; if one fails, the importing module fails too:

  ```js
  // bad.f.js
  export const a = 1;
  export const b = [].x.y;   // fails
  ```

  ```js
  import { a } from "./bad.f.js";
  export default a;   // error: module initialization failed
  ```

  ```js
  import {} from "./bad.f.js";
  export default 0;   // error: module initialization failed
  ```

- Within a single program load, each module identity is evaluated once, and its
  exports are shared by all imports of that module:

  ```js
  // a.f.js
  export default [];
  ```

  ```js
  // main.f.js, where b.f.js and c.f.js each do: import a from "./a.f.js"; export default a;
  import b from "./b.f.js";
  import c from "./c.f.js";
  export default [b, c];   // DataJS: const $0=[];export default [$0,$0];
  ```

- Module identity is determined by the host, not by the file's loading path. If a
  host assigns distinct identities to the same file, those modules are evaluated
  separately. Under [Node resolution](#module-resolution), the identity is the
  resolved file URL, so one file is one module.
- Cyclic module dependencies are not supported.

## Local Bindings

Local import bindings follow the same naming rules as
[constants](../../bindings/constants/README.md), and like constants cannot be
reassigned. For example, this creates a local binding named `from`:

```js
import from from "./f.f.js";   // a binding named from
export default from;
```

Import bindings share the module's top-level lexical scope with other bindings and
must not duplicate their names.

All imports must appear before other module statements
([module structure](../README.md)).

## Module Specifiers

A module specifier is a [string literal](../../values/strings/README.md) that
starts with `./`, `../` or `/`:

```js
import a from "./a.f.js";          // relative to this module
import b from "../lib/b.f.js";     // relative, one folder up
import c from "/home/me/c.f.js";   // an absolute path
import r from "./node_modules/functionalscript/fjs/types/ref_map/module.f.js"; // a package, by its path
```

## Module Resolution

Under the Node host profile, supported module specifiers are resolved as follows:

- a specifier resolves against the importing module's file URL;
- symlinks are resolved to their targets, and a module's identity is its resolved
  file URL;
- percent-encoded characters work: `"./d%23x.f.js"` loads the file `d#x.f.js`.

## Module Format

An import without the attribute is read by the module parser whatever the file it
resolves to is called, as a root input is
([file types](../../command-line/file-types/README.md)):

| Extension | Read as |
|-----------|---------|
| `.f.js`, `.js`, `.mjs`, `.data.js`, `.ts`, `.cjs`, `.txt`, none | a module |
| `.json` | JSON, with the attribute ([below](#json-imports)) |

Node takes the format from the extension instead: it refuses to import a `.txt`
file, and reads a `.cjs` file as CommonJS, where the `export` syntax of a
FunctionalScript module is a syntax error. So a module importing either compiles
here, although Node would fail to load it.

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

## Outputs

`fjs compile` resolves imports and inlines them, so its output is one
self-contained file that imports nothing.

## Reference

- ECMA-262: [Imports](https://tc39.es/ecma262/#sec-imports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import>
