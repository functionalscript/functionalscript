# BigInt Conversion

```js
export default (...a) => [BigInt(a[0]), BigInt("9007199254740993"), BigInt(true)];
```

`BigInt(exp)` converts its operand to a `bigint`, following JavaScript's
explicit BigInt conversion. It is a unary conversion operator, like
[`Number(exp)`](../number/README.md).

## Results

| Operand | Result |
|---------|--------|
| a `bigint` | itself |
| `true`, `false` | `1n`, `0n` |
| a finite integral number, also outside the safe-integer range | exact: `BigInt(2 ** 60)` is `1152921504606846976n` |
| `-0` | `0n` |
| a fraction, `NaN`, an infinity | fails |
| `null`, `undefined` | fails |

## Strings

A string is parsed as an integer, without rounding through a number.
Surrounding JavaScript whitespace is ignored.

| Expression | Result |
|------------|--------|
| `BigInt("")`, `BigInt("  ")` | `0n` |
| `BigInt("-007")` | `-7n`: decimal signs and leading zeros are accepted |
| `BigInt("0xFF")` | `255n` |
| `BigInt("0o7")`, `BigInt("0b11")` | `7n`, `3n` |
| `BigInt("9007199254740993")` | `9007199254740993n`, exact |

These fail:

| Expression | Why |
|------------|-----|
| `BigInt("1.0")` | a decimal point |
| `BigInt("1e3")` | an exponent |
| `BigInt("1_0")` | a numeric separator |
| `BigInt("1n")` | a bigint suffix |
| `BigInt("-0x1")` | a signed non-decimal prefix |
| `BigInt("12a")` | an invalid digit |

## Arrays and Objects

Containers are made primitive with the number hint before conversion:

- an array joins its elements, so `BigInt([7])` is `7n`;
- an object tries its own `valueOf` before `toString`.

Failures propagate from operand evaluation and from those methods
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)).

## `BigInt` Is Not a Value

`BigInt` cannot be bound, shadowed, passed as an argument, or read on its own.
No static members are admitted. Property names such as `{ BigInt: 1 }` and
`o.BigInt` remain ordinary property names.

## Call Shapes

The operator takes exactly one plain operand. These are compilation errors, with
`BigInt takes one argument`:

```js
BigInt()
BigInt(a, b)
BigInt(...a)
```

JavaScript also fails on a zero-argument call, but ignores extra arguments.
FunctionalScript follows its conversion-operator arity rule.

`BigInt?.(x)` is refused, because the operator is not a value to guard.

A computed numeric property key still requires `Number(...)`.

## Outputs

- **EDAG**: the operator is preserved as `['BigInt', exp]`.
- **JavaScript output**: `BigInt(exp)`.

## Reference

- [ECMA-262: BigInt](https://tc39.es/ecma262/#sec-bigint-constructor)
- [MDN: BigInt](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt)
