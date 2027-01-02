# A Module Is a Function

FunctionalScript models a module as a function that receives its imports and
produces an object containing its exports. This is a model of the module's
meaning, not a syntax it is written in:

| Module | Function |
|--------|----------|
| its imports | its parameters, in source order |
| its constants | the constants of its body |
| the object of its exports ([exporting a value](../exports/README.md)) | what it returns; `export default` is that object's `default` member |
| a module that ends in `throw` | a function whose body ends in `throw`: it returns nothing and fails |

So a module's imports and constants are one scope, as a function's parameters
and body constants are: one namespace, each name bound once, and a name used only
after it is declared.

## In the EDAG

Before linking, a module's graph reads import `i` from its arguments:

| Import | EDAG |
|--------|------|
| the module slot | `['.', ['args'], i]` |
| a binding, selecting its export from the slot | `['.', ['.', ['args'], i], name]`, where `name` is `default` for a default import |
| an empty import list, which binds no name | the bare slot |

Linking replaces each import with the export it selects from the module that
import resolves to, applying the module to its imports, so the linked program has
no parameter left. Two imports of one module identity are one application,
shared, as [importing](../imports/README.md) requires.

## A Module That Ends in `throw`

JavaScript accepts `throw` at the top level of a module. A module being a
function, a block's rule ([functions](../../functions/README.md)) is the module's. After its imports and every
`const`, exported or not, `throw expression;` may stand where `export default`
would: in place of it, not beside it, and nothing follows it.

Such a module fails at every load and exports nothing:

- a module that imports it fails to load too, as one importing a module that
  reads `null.x` at load does;
- the graph output writes it, as it writes a module holding
  `const c = null.x;`, since it evaluates none of it;
- the code outputs write a `throw` of what it failed with;
- the value outputs evaluate it, and fail as they fail on that module
  ([output](../../command-line/output/README.md)).

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
