## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `imports` in [`module.f.js`](../module.f.js), each with its real output.

### What Is Refused

Errors in both languages:

- **An absent export.** One the dependency does not export is an error, even when
  its binding is unused. `toString` or `hasOwnProperty` from a module that does
  not export them is an absent export, not a built-in.
- **A local binding that is no `const` name.** `import { a as let }` and
  `import eval from "./e.f.js"` are errors (`reserved word`).
- **A binding that duplicates** another import or a module constant.
- **A wrong attribute.** Any key but `type`, or any value but `"json"`.
- **An attribute that disagrees with the extension.** A `.json` file imported
  without it, and any other file imported with it: data a program did not
  declare cannot stand where it expects a module.

Valid JavaScript, refused by design:

- **A circular dependency.**
- **An import after an export**
  ([an import after an export](../dev/import-after-export/README.md)).

Outside the Node profile:

- **Unsupported specifier classes** are refused, not reinterpreted as sibling
  filesystem paths: absolute `file:` imports, query and fragment components, bare
  packages and other URL schemes.
- **Preserve-symlinks modes** are not supported profiles.

Not supported yet:

- Bare specifiers, such as `"lodash"`, which a host resolves by its package or
  import-map rules.
- Namespace imports, string-literal export names, bare side-effect imports, and
  re-exports.
- From JavaScript's attribute syntax: the key written as a string,
  `with { "type": "json" }`; a trailing comma after the pair; and `with {}` on an
  import that is not JSON.
- `"json"` is the one type ECMAScript defines; `"text"` and `"bytes"` are
  proposals, waiting on their standardization.

### Links

- Namespace imports are tracked in [namespace-import](../../todo/2220-namespace-import.md).
- The host boundary, its tests and the remaining support work are in the [module-resolution TODO](../../../fjs/compiler/todo/module-resolution-compatibility.md).
- `"text"` and `"bytes"` import attributes are blocked on their standardization: [import-text-bytes](../../../todo/blocked/import-text-bytes.md).
