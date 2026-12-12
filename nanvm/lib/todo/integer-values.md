## Keep integer results in `Any` across bitwise operations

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
Start with `|`, arithmetic right shift `>>` and logical right shift `>>>`.
Check whether the savings justify any increase in value size, dispatch
cost or generated code size. Measure bitwise loops and the compiler on
the same inputs before and after.

Keep a single observable JavaScript Number type. Check mixed-representation
equality, `typeof`, property keys, signed zero and promotion to binary64
when arithmetic exceeds the stored range. Cover the sign bit, shift counts
of 31 and 32, `-1 >>> 0`, and the existing [integer conversions](../src/vm/number/int32_coercion.rs)
for fractions, infinities and NaN. Preserve BigInt operations and errors
when the numeric types are mixed.
