# `in`

```js
export default "x" in { x: 1 };
```

`"k" in o` asks whether `o` owns an entry under the key `k`.

## The Answer

It is `true` when:

- `o` owns an enumerable entry under `k`: a member of an object, or an element
  of an array, one holding `undefined` included;
- or `k` is `length` and `o` is an array or a function, which own it without
  enumerating it.

It is `false` otherwise: of a function, which owns no entry, and of an object or
an array without one.

It throws for `null`, `undefined` and every primitive, the `TypeError`
JavaScript's `in` throws.

| Expression | Result |
|------------|--------|
| `"x" in { x: 1 }` | `true` |
| `"x" in { x: undefined }` | `true` |
| `"x" in {}` | `false` |
| `"length" in []` | `true` |
| `"0" in "abc"` | throws |

## `in` and `hasEntry`

The question is `hasEntry`'s for an entry
([reading an entry](../../property-access/entries/README.md)):

| | Constant key | Computed key |
|-|--------------|--------------|
| Read | `o.k` | `entry(o, k)` |
| Presence | `"k" in o` | `hasEntry(o, k)` |

The operators read `length` and the helpers do not, since a helper lists what
`Object.entries` lists, the enumerable entries. So the operator has a body of its
own beside the helper's.

## The Key Is a String Literal

The key is a string literal, bare or in parentheses since a group vanishes, and
nothing else. A number, a name, an operator's result or an `in` of its own is
refused at the operator, with `the left operand of in must be a string literal`.
A key computed at run time is `hasEntry`'s to test.

The literal may not name a property a built-in prototype gives a value, such as
`toString`, `push`, `__proto__` and the rest of that inventory. It is refused as
the key of a read is, with `prohibited property name`.

The read's one exemption holds here too: `length`, which an array and a function
own without enumerating it, is a key, and `"length" in []` is `true` as in
JavaScript.

Any other string is a key: an index-like `"0"`, a keyword's word `"if"`, the
empty string.

## Why Not JavaScript's `in`

JavaScript's `in` asks whether a property exists anywhere on the prototype
chain, so `"toString" in {}` is `true`. FunctionalScript has no chain, and
answering for own entries would give accepted text a different successful result
than JavaScript gives it ([principles](../../principles/compatibility/README.md)).

For a literal key outside the inventory the chain has nothing to say:

- a FunctionalScript value owns no non-enumerable string key outside it;
- the chain adds only inventory names.

So JavaScript finds such a key exactly where the own entry is, and the two
languages agree on every value the language can build. A computed key is
refused for the same reason: a name the compiler cannot see, it cannot refuse.

## Precedence

`in` is a relational operator, on one level with `<` and `instanceof`, and
left-associative as they are ([precedence](../precedence/README.md)):

```js
"a" in o === true   // ("a" in o) === true
"a" in o < 2        // ("a" in o) < 2
"a" in (1 < 2)      // the right operand groups as <'s would
1 < 2 in o          // (1 < 2) in o, refused for its left operand
```

## Reserved Word

`in` is a reserved word, as `instanceof` is: it names no `const` and no
parameter, while `{ in: 1 }` and `a.in` are a key and a property name as in
JavaScript.

`for (k in o)` is a different grammar, a statement the language does not have.
Because JavaScript reads `for (x in` as that statement, its grammar admits no
`in` in the first clause of a `for (…; …; …)` header outside a bracket, and
neither does this language
([loops](../../control-flow/loops/README.md#the-header)): there the operator is
written in parentheses.

## Outputs

- **EDAG**: the node is `['in', key, exp]`. The key is a *spelling*, carried as
  `instanceof`'s constructor name is, and never an operand.
- **FunctionalScript writer**: spaces around the word, `"k" in o`.

## Examples

```js
export default (...a) => "x" in [{ x: 1 }, {}][Number(a[0])];
```

Called with `0` it returns `true`; called with `1`, `false`.

## Reference

- ECMA-262: [Relational operators](https://tc39.es/ecma262/#sec-relational-operators)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/in>
