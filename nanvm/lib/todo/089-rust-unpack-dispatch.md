## 89. Rust Unpack dispatch.

**Priority:** P3
**Status:** open

### Current dispatch

A real dispatch mechanism has since landed: `nanvm/lib/src/vm/dispatch.rs`
defines a `Dispatch` trait with one method per type of an `Any`
(`nullish`/`bool`/`number`/`string`/`bigint`/`object`/`array`/`function`),
and the coercion visitors (`number_coercion.rs`, `string_coercion.rs`,
`primitive_coercion.rs`) implement it. `Any::dispatch` reads the type
once and passes the value, under that type, to the visitor's method for it.

What it does *not* do is what the sketch below actually proposed: a
compile-time `Unary<Operation>` tag (`UnaryPlus`, `UnaryMinus`, etc.)
where the *operation* is a generic parameter and each numeric type
implements `Unary<Tag>` per operation, letting `Unpack` dispatch on both
axes (value variant × operation tag) through the type system. `Dispatch`
only dispatches on the value variant at runtime — there's no tag type,
and no generic `do::<Operation>()`. For example, `nanvm/lib/src/vm/any/neg.rs`
still hand-implements `Neg for Any` with a direct `match self.to_numeric()`
over `Numeric::Number`/`Numeric::BigInt`, not through `Dispatch` or any
`Unary<Operation>`-style trait.

So: the runtime-dispatch-over-variants idea is done via `Dispatch`.
The compile-time operation-tag idea below is still an open proposal,
not implemented anywhere.

```rust
trait Unary<Tag> {
    type Result;
    fn do(self) -> Self::Result;
}

struct UnaryPlus;
impl Unary<UnaryPlus> for Number {
    type Result = Any;
    fn do(self) -> Self::Result;
}

impl<Operation> Unary<Operation> Unpack {
    type Result = Any;
    fn do(self) -> Self::Result {
        match ... {
            Number(v) => v.do::<Operation>(),
            ...
        }
    }
}
```
