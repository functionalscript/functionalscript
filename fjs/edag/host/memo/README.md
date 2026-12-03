# Memo

The EDAG interpreter that remembers: within one call, each shared node is
evaluated once and its value reused, so a `const` read twice is computed once
and a shared `{}` is one object. [`module.f.js`](./module.f.js) holds it.

```js
import { identityAnalysis } from '../../analysis/module.f.js'
import { unwrap } from '../../../types/result/module.f.js'
import { memo } from './module.f.js'

// [o, o] with o = {}: one object node, reached twice.
const o = ['{}', []]
const [, value] = memo(unwrap(identityAnalysis(['[]', [o, o]])))({ args: [] })
value[0] === value[1] // true: one object
```

|Export              |Does                                                                   |
|--------------------|-----------------------------------------------------------------------|
|`memo(analysis)`    |interprets a whole analyzed graph, given the module's `args`           |
|`invoke`            |calls a function value, evaluating its body with a fresh cache         |
|`invokeWith(runtime)`|`invoke`, with built-in members resolved through `runtime`            |
|`eachWith(runtime, steps)`|evaluates roots over one frame, a shared node once, within a step budget|

**The cache is per call.** Each invocation of a function starts an empty cache
and keeps its captures by identity, so two calls of one function build two
fresh objects, as JavaScript does.

**Tail calls run in place.** A call in tail position replaces the current
invocation, so a function that iterates by calling itself last holds one cache
and constant host stack.

**A program is run from its table, a call from the graph.** `memo` takes
[`analysis`](../../analysis/README.md)'s table of the whole program, which finds
its shared nodes once. A function's body is not read into a table when it is
called: the call evaluates the body's own nodes and keeps each value under the
node that answered it, so one shared node is one value, as the identity table
counts it. The first few values are kept in a list searched with `===` and
the rest in a [reference map](../../../types/ref_map/module.f.js): most calls
evaluate a handful of nodes, and a map costs more to start than a handful of
comparisons. A call reads
the nodes it reaches and no others. A table would be the body, every body
nested in it and every value the function captured, walked again at each call.

[`amnesia`](../amnesia/README.md) is the other interpreter, which forgets, and
the demo on [`fjs/edag`](../../README.md)'s page shows the two side by side.
The compiler uses `memo` to initialize modules, and NaNVM's value tests check
against it.
