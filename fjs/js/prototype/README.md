# Built-in prototype names

The names JavaScript finds on a built-in prototype, and what a
FunctionalScript module may do with each. [`module.f.js`](./module.f.js)
holds the lists — `prototypeNames`, the union of the seven prototypes, and
its partition into `prohibitedCalls` and `allowedCalls` — and the compiler
([`fjs/compiler/parser`](../../compiler/parser/module.f.js)) applies them; this table
is the same data with the reason for each row.

Two rules, both by name alone, since the receiver's type is unknown at
compile time:

- **Read** (`a.x`, `a["x"]`): every prototype name is refused but `length`,
  which an array, a string and a function own, so the read agrees with
  JavaScript. A detached built-in is a function that only fails, so the
  language never has one as a value, and the VM needs no prototype.
- **Call** (`a.x(...)` and optional-chain forms such as `a?.x(...)`): a name
  in `prohibitedCalls` is refused; every other prototype name but `length` is a
  member function the VM answers by the receiver's type, and `length`, which
  a value owns, is a call of what the value holds. An own property of the
  name on an object shadows the built-in, a type without the built-in throws
  the `TypeError` JavaScript throws. An unguarded nullish receiver throws before
  its arguments are evaluated; [optional chaining](../../../spec/property-access/optional-chaining/README.md)
  short-circuits the remaining chain, including arguments, at a nullish receiver
  or callee guarded by `?.`.

✅ means allowed and ❌ prohibited. The lists are ECMAScript 2025's, Annex B
included, string keys only.

The set of refused reads is closed for 1.x, since refusing one more name breaks
a module that reads its own field of that name. ECMAScript 2026 and 2027 add no
name to these seven prototypes. A name a later edition adds is read as any other
name is, an own property or `undefined`, and a type the language gains, such as
`Map`, does not refuse its prototype's names, `size` or `get`, on every value.
A call may be admitted at any time: an own property of the name shadows it.

An allowed call is answered by a
body written once in FunctionalScript, in
[`js/runtime`](../runtime/README.md), keyed by receiver type and name and
pinned inside these lists, or, until its body is written, by each VM's own
native implementation.

| name | read | call | where, why |
|---|---|---|---|
| `__defineGetter__` | ❌ | ❌ | Object. Annex B. Mutates an object. |
| `__defineSetter__` | ❌ | ❌ | Object. Annex B. Mutates an object. |
| `__lookupGetter__` | ❌ | ❌ | Object. Annex B. Prototype reflection. |
| `__lookupSetter__` | ❌ | ❌ | Object. Annex B. Prototype reflection. |
| `__proto__` | ❌ | ❌ | Object. Annex B. Accessor that reads and replaces the prototype. |
| `anchor` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `apply` | ❌ | ❌ | Function. Passes `this`, which no function here reads. |
| `arguments` | ❌ | ❌ | Function. Annex B. Data property, throws in strict mode. |
| `at` | ❌ | ✅ | Array, String. Pure element or code unit read, negative from the end. |
| `big` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `bind` | ❌ | ❌ | Function. Fixes `this`, which no function here reads. |
| `blink` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `bold` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `call` | ❌ | ❌ | Function. Passes `this`, which no function here reads. |
| `caller` | ❌ | ❌ | Function. Annex B. Data property, throws in strict mode. |
| `charAt` | ❌ | ✅ | String. Pure code unit read. |
| `charCodeAt` | ❌ | ✅ | String. Pure code unit read. |
| `codePointAt` | ❌ | ✅ | String. Pure code point read. |
| `concat` | ❌ | ✅ | Array, String. Pure, answers a new value. |
| `constructor` | ❌ | ❌ | Object, Array, String, Number, Boolean, BigInt, Function. Data property, reaches `Function`. |
| `copyWithin` | ❌ | ❌ | Array. Mutates. |
| `endsWith` | ❌ | ✅ | String. Pure. |
| `entries` | ❌ | ❌ | Array. Answers an iterator, a type the language lacks. |
| `every` | ❌ | ✅ | Array. Pure, callback gets element, index, array. |
| `fill` | ❌ | ❌ | Array. Mutates. |
| `filter` | ❌ | ✅ | Array. Pure, answers a new array. |
| `find` | ❌ | ✅ | Array. Pure. |
| `findIndex` | ❌ | ✅ | Array. Pure. |
| `findLast` | ❌ | ✅ | Array. Pure. |
| `findLastIndex` | ❌ | ✅ | Array. Pure. |
| `fixed` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `flat` | ❌ | ✅ | Array. Pure, answers a new array. |
| `flatMap` | ❌ | ✅ | Array. Pure, answers a new array. |
| `fontcolor` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `fontsize` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `forEach` | ❌ | ❌ | Array. Answers `undefined`, exists for side effects. |
| `hasOwnProperty` | ❌ | ❌ | Object. Reflection, superseded by the [`entry` pattern](../../../spec/property-access/entries/README.md). |
| `includes` | ❌ | ✅ | Array, String. Pure, SameValueZero so `NaN` is found. |
| `indexOf` | ❌ | ✅ | Array, String. Pure, strict equality so `NaN` is not found. |
| `isPrototypeOf` | ❌ | ❌ | Object. Prototype reflection. |
| `isWellFormed` | ❌ | ✅ | String. Pure surrogate check. |
| `italics` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `join` | ❌ | ✅ | Array. Pure, elements converted to string. |
| `keys` | ❌ | ❌ | Array. Answers an iterator. |
| `lastIndexOf` | ❌ | ✅ | Array, String. Pure, strict equality. |
| `length` | ✅ | ✅ | Array, String, Function. Data property each value owns, so the read agrees with JavaScript. On neither list: a call of it is a call of what the value holds, a function on an object, a `TypeError` on an array, a string or a function. |
| `link` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `localeCompare` | ❌ | ❌ | String. Reads the host locale. |
| `map` | ❌ | ✅ | Array. Pure, answers a new array. |
| `match` | ❌ | ❌ | String. Coerces its argument to a `RegExp`. |
| `matchAll` | ❌ | ❌ | String. Coerces its argument to a `RegExp`. |
| `name` | ❌ | ❌ | Function. Data property, unobservable by the spec. |
| `normalize` | ❌ | ❌ | String. Depends on the engine's Unicode version. |
| `padEnd` | ❌ | ✅ | String. Pure. |
| `padStart` | ❌ | ✅ | String. Pure. |
| `pop` | ❌ | ❌ | Array. Mutates. |
| `propertyIsEnumerable` | ❌ | ❌ | Object. Reflection. |
| `push` | ❌ | ❌ | Array. Mutates. |
| `reduce` | ❌ | ✅ | Array. Pure, throws on an empty array with no initial value as JavaScript does. |
| `reduceRight` | ❌ | ✅ | Array. Pure, same. |
| `repeat` | ❌ | ✅ | String. Pure, `RangeError` on a bad count as JavaScript does. |
| `replace` | ❌ | ✅ | String. Pure with a string pattern, the only pattern this language can spell. |
| `replaceAll` | ❌ | ✅ | String. Same. |
| `reverse` | ❌ | ❌ | Array. Mutates. `toReversed` is the pure form. |
| `search` | ❌ | ❌ | String. Coerces its argument to a `RegExp`. |
| `shift` | ❌ | ❌ | Array. Mutates. |
| `slice` | ❌ | ✅ | Array, String. Pure. |
| `small` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `some` | ❌ | ✅ | Array. Pure. |
| `sort` | ❌ | ❌ | Array. Mutates. `toSorted` is the pure form. |
| `splice` | ❌ | ❌ | Array. Mutates. `toSpliced` is the pure form. |
| `split` | ❌ | ✅ | String. Pure with a string separator, the only one this language can spell. |
| `startsWith` | ❌ | ✅ | String. Pure. Defined once, in [`js/runtime`](../runtime/module.f.js). |
| `strike` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `sub` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `substr` | ❌ | ❌ | String. Annex B. Deprecated alias of `substring` and `slice`. |
| `substring` | ❌ | ✅ | String. Pure. |
| `sup` | ❌ | ❌ | String. Annex B. Legacy HTML wrapper. |
| `toExponential` | ❌ | ✅ | Number. Specified exactly. |
| `toFixed` | ❌ | ✅ | Number. Specified exactly. |
| `toLocaleLowerCase` | ❌ | ❌ | String. Reads the host locale. |
| `toLocaleString` | ❌ | ❌ | Object, Array, Number, BigInt. Reads the host locale. |
| `toLocaleUpperCase` | ❌ | ❌ | String. Reads the host locale. |
| `toLowerCase` | ❌ | ✅ | String. Pure: the Unicode Default Case Conversion at the [pinned Unicode version](#unicode-version). Full mappings, so the result can be longer; a lone surrogate is kept. A predicate asking it whether a character is a letter accepts the Kelvin sign, which lowercases to `k`. |
| `toPrecision` | ❌ | ✅ | Number. Specified exactly. |
| `toReversed` | ❌ | ✅ | Array. Pure, answers a new array. |
| `toSorted` | ❌ | ✅ | Array. Pure, default order by string conversion. The order an inconsistent comparator gives is the engine's (`todo/to-sorted-inconsistent-comparator.md`). |
| `toSpliced` | ❌ | ✅ | Array. Pure, answers a new array. |
| `toString` | ❌ | ✅ | Object, Array, String, Number, Boolean, BigInt, Function. Pure on each type; functions answer [EDAG-derived text](../../edag/function-text.md) in VM execution. The native VM refuses this conversion for functions without associated text. |
| `toUpperCase` | ❌ | ✅ | String. Pure: the same conversion upward, `'ß'.toUpperCase()` is `'SS'`. |
| `toWellFormed` | ❌ | ✅ | String. Pure. |
| `trim` | ❌ | ✅ | String. Pure. |
| `trimEnd` | ❌ | ✅ | String. Pure. |
| `trimLeft` | ❌ | ❌ | String. Annex B. Deprecated alias of `trimStart`. |
| `trimRight` | ❌ | ❌ | String. Annex B. Deprecated alias of `trimEnd`. |
| `trimStart` | ❌ | ✅ | String. Pure. |
| `unshift` | ❌ | ❌ | Array. Mutates. |
| `valueOf` | ❌ | ❌ | Object, String, Number, Boolean, BigInt. Coercion protocol, which the operators already spell. |
| `values` | ❌ | ❌ | Array. Answers an iterator. |
| `with` | ❌ | ✅ | Array. Pure, `RangeError` out of range as JavaScript does. |

| | names |
|---|---|
| all | 100 |
| read allowed | 1 |
| call allowed | 46, and `length` as an own property |
| call prohibited | 53 |

## Unicode version

`toLowerCase` and `toUpperCase` are defined over "the latest version of the
Unicode Standard", so two engines shipping different Unicode versions can
case a newly assigned character differently. A module must mean one thing
everywhere, so the language pins the version: **Unicode 18.0.0**, the one the
pinned Rust standard library carries
([`fjs/ci/config`](../../ci/config/module.f.js)). NaNVM converts through that
library and asserts the version at compile time
([`nanvm/lib/src/vm/string/casing.rs`](../../../nanvm/lib/src/vm/string/casing.rs)),
so a build whose library carries another version does not build; the pin
moves only with the toolchain. A host engine on another Unicode version is an
engine-defined edge the spec documents
([built-in member functions](../../../spec/built-ins/member-functions/README.md)),
reachable through text the module does not control, such as a search query.
`normalize` stays refused: nothing pins the engine's normalization tables.

The admission was proposed as a `todo/` and
[approved by `sergey-shandar`](https://github.com/functionalscript/functionalscript/pull/2863#issuecomment-6139577755),
the language designer
([DESIGN.md §12](../../../doc/DESIGN.md#12-preserve-harmless-javascript-conventions)).
The alternatives it rejected: an ASCII-only meaning, since the same source
would then answer differently on a JavaScript engine and on NaNVM; and a
run-time refusal of a non-ASCII receiver, which would throw on ordinary text
where the host engine running the source directly does not.

Memo and Amnesia render represented functions through the shared EDAG-derived
renderer; the Rust compiler embeds that code-only text in compiled native
functions. Captures appear as slot names, without their values. The
[conversion proofs](../../edag/host/convert/proof.f.js) and
[native function-text fixture](../../../nanvm/harness/fixtures/function-text.mjs)
cover direct and indirect conversion. Ordinary JavaScript execution and
callables produced by [runtime compilation](../../edag/values.md#runtime-compilation)
retain their host's function text under the
[function-source exception](../../../spec/principles/function-text/README.md).
[Native semantic EDAG association](../../compiler/todo/associate-edag-with-functions.md)
for hashing or retrieval remains separate work: stored text is not a
retrievable code graph, and current text rendering does not wait for that
association.
