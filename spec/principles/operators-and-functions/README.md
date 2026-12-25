# Operators and Functions

**A built-in is a function or an operator, and only an operator's arguments are
counted at compile time.** That is the rule for the built-ins a module names by a
word: a global word or a namespace's member. A member function of a receiver is a
third kind.

| Kind | Examples | A value? | Argument count checked at compile time? |
|------|----------|:--------:|:---------------------------------------:|
| function | `Object.is`, `Number.isSafeInteger`, the [`entry` helper](../../property-access/entries/README.md), any arrow | yes | no |
| operator | `+`, `*`, `typeof`, `Number(x)`, `String(x)`, `Boolean(x)` | no | yes |
| member function | `[1].slice(1)`, `"a".trim()` | no | no |

A member function is a call on a value's prototype, which is no value of the
language, since its read alone is refused
([property access](../../property-access/README.md)). Its call takes its arguments
as a function's does, unchecked at compile time
([member functions](../../built-ins/member-functions/README.md)).

## Functions

A function is a value. A value can be bound, passed and cached, so the compiler
cannot see every call of it:

```js
const f = Number.isSafeInteger;
```

So **no call's argument count is checked at compile time.** Where the call is
made, every argument is evaluated, and the function's parameter list binds them,
as in JavaScript:

- a rest parameter collects the extra arguments;
- a default fills a missing one ([parameters](../../functions/parameters/README.md));
- otherwise a missing argument is `undefined`, and an extra one is ignored.

```js
((...xs) => xs.length)(1, 2)   // 2
Number.isInteger(1, 2)         // true
```

A guarded call on a nullish callee, `f?.(x)`, makes no call and evaluates no
argument ([optional chaining](../../property-access/optional-chaining/README.md)).

## Operators

An operator is a construction of the language. It is no value, so the compiler
sees every use, and each use takes **a fixed set of operands**, checked at
compile time. Any other set is a compilation error.

`Number` takes none or one, `Number()` being `0`. These are refused by design,
with `Number takes one argument`, and the same shapes of `String` and `Boolean`:

```js
Number(a, b)
Number(...a)
```

`Boolean()` supplies `undefined` to its common-runtime body, just as
`Boolean(undefined)` does.

The mistake the fixed set prevents is a quiet one, a call whose written arguments
say more than the conversion does:

| Source | Reads as | JavaScript does |
|--------|----------|-----------------|
| `Number(s, 16)` | a radix, as `parseInt(s, 16)`'s is | evaluates the `16` and ignores it |
| `Number(...a)` | a conversion of `a` | converts whichever value comes first, or answers `0` where there is none |

## Words That Are Never Values

**A word naming a JavaScript object with members of its own is never a value.**
`Number`, `String` and `Object` are such words.

1. In JavaScript each is a function that is also a namespace:
   `Number.isSafeInteger`, `String.fromCharCode`.
2. Were `Number` a FunctionalScript value, this valid JavaScript, `true` there,
   would be accepted:

   ```js
   const x = Number;
   export default x.isSafeInteger(5);
   ```

   It would read `isSafeInteger` from a plain function, `undefined`, so the call
   would fail. That breaks the requirement that a successful
   FunctionalScript execution and a JavaScript one have the same result
   ([compatibility](../compatibility/README.md)).
3. So each word is reserved: an operator where the language calls it, `Number(x)`
   and `String(x)`, and a namespace of functions where it reads the members the
   language admits
   ([built-in static functions](../../built-ins/static-functions/README.md)).

Being no value, neither has a nullishness to guard: `Number?.(x)` and
`Object?.is` ask nothing, and are refused by design (`reserved word`).

