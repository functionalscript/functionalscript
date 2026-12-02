# Host values

What an interpreter evaluates to once a value is the host's own
([the issue](../todo/host-values.md)): a primitive, an array and an object
are what they are in the host, and a function is a host function answering
its description ([`types.ts`](./types.ts)). Nothing that runs today
answers these yet; the modules here are built beside
[`../value`](../value/README.md), which holds the same operations over
evaluated EDAG, until the interpreters over them are measured.

|Module                                     |Holds                                                                     |
|-------------------------------------------|--------------------------------------------------------------------------|
|[`module`](./module.f.js)                  |`toEdag`: a host value written out as evaluated EDAG, sharing kept; `toData`|
|[`semantics`](./semantics/module.f.js)     |`isNullish`, `same`, `is`, `structEq`, and the operator tables            |
|[`spread`](./spread/module.f.js)           |what a spread contributes to an array and to an object                    |
|[`primitive`](./primitive/module.f.js)     |numeric, bitwise and relational operators on primitives                   |
|[`call`](./call/module.f.js)               |fixed and rest bindings of a bare call, and making it through an invoker  |
|[`property`](./property/module.f.js)       |property lookup: own data, an indexed `length`, a function's `length`     |
|[`convert`](./convert/module.f.js)         |values to primitives, strings and numbers, array `join`, a function's text|
|[`array_method`](./array_method/module.f.js)|the array methods answered natively                                      |
|[`method`](./method/module.f.js)           |a built-in call: the runtime's `dot` first, the native answer otherwise   |
|[`operations`](./operations/module.f.js)   |the dispatcher: one node evaluated, the calls of functions with no body   |
|[`amnesia`](./amnesia/module.f.js)         |the interpreter that remembers nothing but groups and what it is given    |
|[`memo`](./memo/module.f.js)               |the executor that shares by identity: `memo`, `eachWith` and `invoke`     |
|[`precompute`](./precompute/module.f.js)   |what a function computes the same way in every call, evaluated once       |
|[`fixture`](./fixture/module.f.js)         |`fromEdag`: a fixture written as evaluated EDAG, as its host value        |

Much of [`../value`](../value/README.md) has no counterpart, because the
host already does it: truthiness and `typeof`, building an array or an
object, an object's key order, a property
read, which is [`entry`](../../types/object/entry/module.f.js), and `at` and
`slice`, which are the host's methods of those names.

Equality is the host's for every value but one. A member of a function
group is its group and its index, as in evaluated EDAG, because two host
functions may stand for one member: a member reaches its siblings and they
reach it, and FunctionalScript builds no cycle of closures. So `===`,
SameValue and ordered equality are `same`, `is` and `structEq` of
[`semantics`](./semantics/module.f.js), which ask the host first and
compare two functions' descriptions only where it says they differ.
