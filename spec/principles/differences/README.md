# Differences from JavaScript

A FunctionalScript module is a JavaScript module, and a successful run gives
JavaScript's result ([compatibility](../compatibility/README.md)). This page
gathers every place where something differs, or where JavaScript itself leaves
the answer open. Each row names the page that states the rule.

## The Two Semantic Exceptions

Only here may a program succeed with another result than JavaScript gives.

| What | The difference | Page |
|------|----------------|------|
| Identity of arrays and objects | two values made separately may be one object, so `make() === make()` may be `true` | [object identity](../identity/README.md) |
| Text of a function | `String(f)` is the compiler's own spelling, `($0)=>$0+1`, not the source text | [function text](../function-text/README.md) |

Whatever a program computes from such a comparison or such a text differs with
it. Two separately written functions of equal content may compare either way
too ([names and identity](../../functions/names-and-identity/README.md)).

## Where JavaScript Leaves the Answer Open

ECMAScript lets engines differ here, so these are no exceptions. Two JavaScript
engines already disagree on them.

| Operation | What may differ |
|-----------|-----------------|
| `x ** y` and `Math.log2(x)` on numbers | the last digit: `1.1 ** 10` is `2.5937424601000023` on one engine and `2.593742460100002` on another |
| `toString(radix)` of a large integer | the digits: some engines round, FunctionalScript's are exact |
| `toSorted` with an inconsistent comparator | the order |
| `toLowerCase` and `toUpperCase` | a character that a later Unicode version assigned |

The rules are in [member functions](../../built-ins/member-functions/README.md)
and [static functions](../../built-ins/static-functions/README.md).

**What `fjs compile` computes itself of the first three rows does not depend on
the engine it runs on.** For a power it writes the number nearest to the exact
one, for a radix it writes exact digits, and it sorts with its own algorithm.
Letter case is the exception: the compiler asks the engine it runs on, so
`"\u1c89".toLowerCase()` compiles to another string on an engine with an older
Unicode version.

An operation that stays inside an exported function is computed by the engine
that runs the output:

```js
export const power = x => x ** 10;
export default 1.1 ** 10;
```

The output holds `2.5937424601000023` as `default`, and `power(1.1)` may answer
`2.593742460100002` on another engine.

A fractional number with a radix other than ten, `(0.1).toString(3)`, fails when
the compiler computes it.

## Failures and Limits

- **Which failure.** Every failure is the same result. Which error a failing
  program ends with, and at which place, may differ
  ([failure semantics](../failure/README.md)).
- **The thrown value.** A failure that the language makes itself is written to
  a `.js` output as `throw undefined;`, where JavaScript throws a `TypeError`.
  A value that the program throws is kept
  ([output](../../command-line/output/README.md)).
- **Limits.** Recursion depth, string length, memory and time belong to the
  executor. A program may finish on one executor and fail on another
  ([resource limits](../failure/README.md#resource-limits),
  [compiler limits](../../command-line/output/README.md#compiler-limits)).

## What a JavaScript Program Sees

These show when ordinary JavaScript imports a module or its `.js` output. No
FunctionalScript program observes them. The rules for such a program are in
[values and the host](../host-values/README.md).

| What | Source | `.js` output |
|------|--------|--------------|
| a result that the caller changes | a new array on each call | may be one array for all calls, so the change shows in later results |
| an iterable that is not an array | read one item at a time | read to its end before the first step |
| `f.name` | the name JavaScript gives | the writer's spelling |

## What Is Accepted

None of these changes a result. They decide whether a module compiles.

- **A subset.** Most valid JavaScript is refused: classes, `async`, `try`,
  `new` and more ([supported constructs](../compatibility/README.md#supported-constructs)).
- **Global names.** A module may not bind a name that ECMAScript defines
  globally, such as `Map` or `Date`. The list is closed
  ([names](../../bindings/constants/README.md#names)).
- **Built-in names.** A name of a built-in member, such as `name` or `keys`, is
  called and not read. An own property under such a name is read through
  `entry` ([built-in names](../../property-access/built-in-names/README.md),
  [reading an entry](../../property-access/entries/README.md)).
- **A built-in that a later edition adds.** The compiler does not know it. On a
  newer engine, `a.foo` in a `.js` output finds the new built-in, where the
  compiler reads a property the value does not have.
- **Module format.** An import is read as a module whatever its extension, where
  Node refuses `.txt` and loads `.cjs` as CommonJS
  ([module format](../../modules/imports/README.md#module-format)).
- **Import cycles** are refused. JavaScript allows them.

## Outputs and `JSON.stringify`

A `.json` output is stricter than `JSON.stringify`
([output](../../command-line/output/README.md)):

| Value | `JSON.stringify` | `.json` output |
|-------|------------------|----------------|
| `-0` | `0` | `-0` |
| `undefined`, `NaN`, an infinity, a function | `null`, or dropped | refused |

## Reference

- ECMA-262: [Number::exponentiate](https://tc39.es/ecma262/#sec-numeric-types-number-exponentiate),
  [Number.prototype.toString](https://tc39.es/ecma262/#sec-number.prototype.tostring),
  [implementation-approximated](https://tc39.es/ecma262/#implementation-approximated)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Exponentiation>
