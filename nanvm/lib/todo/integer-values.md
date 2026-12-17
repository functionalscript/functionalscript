## Represent integer literals and bitwise results in `Any`

**Priority:** P3
**Status:** open

### Problem

A bitwise operation on JavaScript numbers produces a 32-bit integer.
The VM converts it back to binary64 even when the next operation needs
the same integer bits. For example, `(a | b) >> n` can use a signed
result directly. A computed array index such as `array[Number(x >>> 0)]`
can use an unsigned result after the usual bounds check.

### Investigation

Compare keeping an `i32`, a `u32`, or both in [`Any`](../src/vm/any/mod.rs)
with keeping integers only between adjacent operations in generated Rust.
Start with integer constants, `|`, arithmetic right shift `>>` and logical
right shift `>>>`.

Have the Rust generator recognize exact integer literals in the `i32`
or `u32` range, including constants stored in static arrays and objects.
Choose a consistent representation where both fit. Test `-2147483648`,
`0`, `2147483647`, `2147483648`, `4294967295` and the values just outside
those ranges. Keep `-0` as `f64` so that `1 / -0` stays `-Infinity`.
Fractions and numbers outside the supported ranges also stay binary64.
Only precomputed property keys can discard the sign of zero when
selecting `Index::Element(0)`. Preserve it in `Any`.

Check whether the savings justify any increase in value size, dispatch
cost or generated code size. Measure bitwise loops and the compiler on
the same inputs before and after.

Keep a single observable JavaScript Number type. Check `typeof`, property
keys and promotion to binary64 when arithmetic exceeds the stored range.
Cover the sign bit, shift counts of 31 and 32, `-1 >>> 0`, and the existing
[integer conversions](../src/vm/number/int32_coercion.rs) for fractions,
infinities and NaN. Preserve BigInt operations and errors when the
numeric types are mixed.

### Equality across representations

If `Any` gains integer variants, replace its derived `PartialEq` with a
numeric comparison across variants. Rust's `==` on `Any` implements
JavaScript `===`. [`strict_eq` and `strict_ne`](../src/vm/unstable/mod.rs)
already delegate to `==` and `!=`. Keep that single implementation.
Every `i32` and `u32` converts exactly to `f64`.

Test both operand orders for `Number(1.0)`, `U32(1)` and `I32(1)`. Include
`u32::MAX` against its exact `Number` value and against `I32(-1)` to catch
signed casts. Strings and BigInts remain distinct from numbers.

Check [`same_value` and `same_value_zero`](../src/vm/any/partial_eq.rs)
alongside `==` and `strict_eq`. Integer zero represents positive zero.

| Operands | `==` and `strict_eq` | `Object.is` | `SameValueZero` |
| --- | --- | --- | --- |
| `Number(1.0)`, `U32(1)` | true | true | true |
| `Number(+0.0)`, `I32(0)` | true | true | true |
| `Number(-0.0)`, `U32(0)` | true | false | true |
| `NaN`, `NaN` | false | true | true |
