# Operators and Functions

FunctionalScript has three kinds of built-in: functions, operators and built-in
member functions. They differ in whether they are values, and in whether the
compiler checks how many arguments they take.

| Kind | Examples | A value? | Argument count checked at compile time? |
|------|----------|:--------:|:---------------------------------------:|
| function | `Object.is`, `Number.isSafeInteger`, the [`entry` helper](../../property-access/entries/README.md), any arrow | yes | no |
| operator | `+`, `*`, `typeof`, `Number(x)`, `String(x)`, `Boolean(x)` | no | yes |
| member function | `[1].slice(1)`, `"a".trim()` | no | no |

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

`Number`, `String` and `Boolean` each take no operand or one:

| Source | Result |
|--------|--------|
| `Number()` | `0` |
| `Number("2")` | `2` |
| `String()` | `""` |
| `String(2)` | `"2"` |
| `Boolean()` | `false` |
| `Boolean(1)` | `true` |

`Boolean()` is `Boolean(undefined)`.

The mistake the fixed set prevents is a quiet one, a call whose written arguments
say more than the conversion does:

| Source | Reads as | JavaScript does |
|--------|----------|-----------------|
| `Number(s, 16)` | a radix, as `parseInt(s, 16)`'s is | evaluates the `16` and ignores it |
| `Number(...a)` | a conversion of `a` | converts whichever value comes first, or answers `0` where there is none |

## Built-in Member Functions

A member function is a call on a value's prototype, which is no value of the
language: a member function is only called, never read as a value
([property access](../../property-access/README.md)). Its call takes its arguments
as a function's does, unchecked at compile time
([member functions](../../built-ins/member-functions/README.md)).

## Reserved Global Names

Some global names have a special purpose in FunctionalScript and are not values
by themselves:

| Name | Used as |
|------|---------|
| `Number`, `String`, `Boolean`, `BigInt` | operators: `Number(x)` ([conversions](../../conversions/README.md)) |
| `Number`, `String`, `Object`, `Math` | namespaces of functions: `Number.isSafeInteger`, `String.fromCharCode`, `Object.is`, `Math.max` ([built-in static functions](../../built-ins/static-functions/README.md)) |
| `Array` | the right operand of [`instanceof`](../../operators/instanceof/README.md) |

They are not values because in JavaScript each is an object with members of its
own. `Number`, for example, is a function that is also a namespace. Were
`Number` a FunctionalScript value, this valid JavaScript, `true` there, would be
accepted:

```js
const x = Number;
export default x.isSafeInteger(5);
```

It would read `isSafeInteger` from a plain function, `undefined`, so the call
would fail. That breaks the requirement that a successful FunctionalScript
execution and a JavaScript one have the same result
([compatibility](../compatibility/README.md)).
