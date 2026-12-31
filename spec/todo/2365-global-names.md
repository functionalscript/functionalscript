## Global Names

A name ECMAScript defines globally is a reserved word.

**Priority:** P3
**Status:** open

### Problem

FunctionalScript has no free names, so a global denotes nothing today and a
module may take the word for itself:

```js
const Math = { PI: 3 };
export default Math.PI;      // accepted
```

A reader who knows JavaScript pays for that on every line. And it is a trap
for later: [`2360-built-in.md`](./2360-built-in.md) plans to admit some of
these names as namespaces, and admitting one that a module has already bound
changes what that module means, silently.

Four are refused already, for reasons that are not this one: JavaScript
itself refuses to bind `eval` in strict code, and `undefined`, `NaN` and
`Infinity` are words FunctionalScript keeps so that each denotes its value
wherever a value stands.

### Proposal

A global name is a reserved word: never bound, never a value, and an
ordinary property key like every other reserved word — `{ Object: 1 }` and
`a.Object` are names of properties, as JavaScript has them.

Half of it holds already: a module has no free names, so `export default
Object;` is `const not found`. What the rule adds is the refusal to bind,
and a better answer to the half that holds.

The list is ECMA-262 §19 and whatever 2360 admits beyond it, `WebAssembly`
being the one such name today:

- [ECMA-262 §19, The Global Object](https://tc39.es/ecma262/#sec-global-object)
- [MDN, Standard built-in objects](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects),
  for editions and deprecations

Read them when the list is written. `'Uint8Array' in globalThis` is the
test that tells a name from a typo, and only the head of a path is a name —
`WebAssembly.Module` is a property of one.

### What it costs

It is a breaking change: `const Object = 1;` compiles today, so the pull
request that lands the rule explains the API change and updates affected
importers. Formal breaking-change notices are optional before 1.0.

Here it costs three renames. At `ce2698cf`, `fjs/types/bigint`,
`fjs/media/json/extended` and `fjs/media/json/parser` each hold
`const { isFinite } = Number` — which is the case for the rule rather than
against it, `Number.isFinite` not being the global `isFinite`. They are
FunctionalScript ([`spec/README.md`](../README.md), File Types), so they are
renamed by the same pull request.

### Landing a name at a time

The order this rule sets with [`2360-built-in.md`](./2360-built-in.md) is a
name's, not the list's. What it protects is that a name 2360 admits is one
no module could have bound, so each name is reserved no later than any of it
is admitted, and the list may land whole or a name at a time. `Number` is
the first, reserved together with the conversion it admits
([number conversion](../conversions/number/README.md)), and it brought the
list beside the keywords that open question 3 asks for. `Array` is the
second, reserved together with the one right operand of `instanceof` it
admits ([`instanceof`](../operators/instanceof/README.md)).
`String` is the third, reserved with its conversion
([string conversion](../conversions/string/README.md)).
`Object` is the fourth, reserved with `Object.is`, the first member of it
admitted, `Object.entries` the second
([built-in static functions](../built-ins/static-functions/README.md)).
`Boolean` is reserved with its conversion operator
([boolean conversion](../conversions/boolean/README.md)); its common runtime
body is double negation, and the global word has no standalone function value.
`encodeURIComponent` is reserved with its admission as a first-class global
function ([URI component encoding](../built-ins/static-functions/README.md#uri-component-encoding)).
It may be read, passed and called, but not rebound. Existing imported or local
encoder bindings and the percent library export use `encodeUriComponent`.
Every other name joins that list before 2360 admits any of it.

### Decisions

Our recommendation for 1.0. The language designer has not decided yet; the
decision is to be linked here.

1. **The list.** ECMAScript 2026's global object (ECMA-262 §19), the four
   names finished for ECMAScript 2027 (`Temporal`, `SuppressedError`,
   `DisposableStack` and `AsyncDisposableStack`), and `Intl` and `WebAssembly`,
   which [2360](./2360-built-in.md) lists. Annex B's `escape` and `unescape`
   are outside §19 and stay free: 26 modules here bind `escape`.
2. **It does not grow in 1.x.** Reserving one more name refuses a module that
   compiled. A global of a later edition can still be admitted: a module's own
   binding shadows it, as in JavaScript, so no module changes its meaning.
   Releasing a reserved name breaks nothing.
3. **Host globals** (`console`, `process`, `require`, `fetch`) stay free: they
   differ per runtime, and `fetch` is a name five modules here bind.
4. **Two lists.** `reservedGlobals` holds what the language admits somewhere,
   and `unadmittedGlobals` the rest. Binding either is `reserved word`. Reading
   an unadmitted one stays `const not found`, as it names nothing here.

### Tasks

- [x] The list, the refusal and its proofs. No module here needed a rename: the
      three `isFinite` bindings were gone already.
- [ ] The language designer's decision, linked above.

### Related

- [Number conversion](../conversions/number/README.md) — `Number`, the
  first name reserved under this rule, in
  [`fjs/js/keywords`](../../fjs/js/keywords/module.f.js)' `reservedGlobals`:
  the list beside the keywords that open question 3 asks for.
- [`instanceof`](../operators/instanceof/README.md) — `Array`, the second name
  reserved under this rule, in the same list.
- [String conversion](../conversions/string/README.md) — `String`, the third
  name reserved under this rule, in the same list.
- [Boolean conversion](../conversions/boolean/README.md) — `Boolean`, reserved
  with its conversion operator in the same list.
- [Built-in static functions](../built-ins/static-functions/README.md) —
  `Object`, the fourth, reserved with `Object.is`, in the same list.
- [`2360-built-in.md`](./2360-built-in.md) — which of these names become
  namespaces; each is reserved here no later than it is admitted there
  ([landing a name at a time](#landing-a-name-at-a-time)).
- [`3150-shadowing.md`](./3150-shadowing.md) — shadowing between a module's
  own bindings.
