# EDAG values

The form a value is written out in. A value is data or a function: data is
a primitive, or an array or object node whose items are values; a function
keeps its evaluated captures and its body as an unevaluated EDAG
expression. [`module.f.js`](./module.f.js) holds the shape schemas and
[`types.ts`](./types.ts) the `EdagValue` type.

Nothing here evaluates. The interpreters answer
[host values](../host/README.md), and
[`toEdag`](../host/module.f.js) writes one out in this form for a linker
or an output to read. The contracts (identity, failure, runtime
compilation) are written once in [`../values.md`](../values.md).

- **Identity is the node's.** An array, object or function value is a
  node, and two values are the same value only when they are the same
  node.
- **Undefined is tagged.** `undefined` is the value `['undefined']`, so an
  absent value and a missing one are never confused with JavaScript's own
  `undefined`.

## The modules

|Module                                    |Holds                                                                         |
|------------------------------------------|------------------------------------------------------------------------------|
|[`function`](./function/module.f.js)      |functions from evaluated captures and a body; `ownBodies`                     |
|[`metadata`](./metadata/module.f.js)      |unique, ordered object keys in data supplied from outside                     |
|[`closure`](./closure/module.f.js)        |closure bindings, body scopes and function lengths in supplied data           |
|[`to_unknown`](./to_unknown/module.f.js)  |`toData`: values as ordinary JavaScript values, sharing kept; `toUnknown` compiles functions|

The checks in `metadata` and `closure` are for EDAG that arrives as data,
at an explicit boundary. What `toEdag` writes keeps the invariants by
construction and is not checked again.
