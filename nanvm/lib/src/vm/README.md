# VM

A compiled module returns `Any` and panics on a throw. A caller can pass the module
function to `exports` to evaluate it and obtain its export object. Generated
Rust imports the same value types as handwritten code. Each compiled module
builds the runtime its code uses. [Runtime](../../../../fjs/js/runtime/README.md)

`Any` is sixteen bytes. One word holds who keeps the data, the type, an
index and a length; the other is the number's bits or a pointer to the data.
`String`, `BigInt`, `Array`, `Object` and `Function` are the same sixteen
bytes under the name of their type, so a conversion between one of them and
`Any` is a copy. A constant (`StaticAny`) and a view (`ViewAny<'a>`) have that
shape too. An algorithm that only needs indexed items or pointer identity can
use `IContainer` or `IComplex`.
[Value](./internal/value.rs) · [Storage](./storage/README.md) · [Traits](./internal/mod.rs)

Content addressing (CAVM) is a future evolution of this runtime. Today,
two independently allocated closures can compare unequal even when they
share code and captures. Changing that behavior requires a language-level
decision. The generated operator corpus supplies expectations for the Rust
runtime, and the IR suite checks compiled programs against a JavaScript host.
[Execution models](../../../../fjs/edag/execution-models.md) ·
[Operator corpus](../../../../fjs/nanvm/README.md) · [IR tests](../../../../fjs/ir/from_fast/random/README.md)

## Borrowing values

An operation that only reads an operand takes it as a `ViewAny<'_>`, by
value: `to_boolean`, `typeof_`, `instanceof_`, `in_`, `strict_eq`, logical
negation, a call, a member step, arithmetic and comparisons. A caller that owns the value writes
`value.view()` and keeps the value for reuse. `is_nullish`, `is_nan` and
formatting borrow an `Any`, which a view also lends. `defined` preserves the ownership of its input.
`Array::try_from` takes an owned value as an array, and gives the value back
when it is none. The Rust serializer passes a view of a local value for
inspection. `Array::item`, `Array::argument`, `Array::present`,
`Object::own_property` and `OwnEntries::value_at` lend values for as long as
the container is borrowed. `VAny<'a>` is the short name for `ViewAny<'a>`.
Call `to_any()` when the value must outlive its owner. Generic code using
`SizedIndex::item` still receives an owned value.

Numeric operands use `a.view() - b.view()` when both owners keep their
values. The result is an owned `Any`. Two fresh operands can still move
into an operation. A view of a string lends its code units for parsing,
and bigint operators read borrowed words. Converting an object can run
a method and produce a temporary, which the operator keeps alive.
`to_number()` throws for a bigint. `number_value()` implements explicit
`Number` conversion and accepts one, including in a computed key.

Compiled property steps use [`Index`](./index.rs). Literal names refer to
the module's canonical string constants. A precomputed numeric key
that fits in `u32` becomes an `Element`, with either numeric zero selecting
element zero. Other precomputed numbers use static property names.
Array and string reads of an `Element` need only a bounds check. An object still looks up its decimal property name.
A computed key keeps the result of `Number(value)` until the receiver is
known. `option_dot_index` takes that conversion as a thunk so a skipped
chain cannot evaluate it. Host code and standalone expressions without a
literal table can pass an owned key to `dot_key` and `option_dot_key`.

A call sees its callee: `call` and `call_args` are methods of a view, and
the caller keeps the function it called. The code of a function receives the
function called as a `ViewFunction<'_>` and its arguments as a `Values<'_>`,
and reads its captures through the same interface. Member access sees its
receiver: `dot_key`, `dot_index`, their `option_` forms and
`member_present_key` and `member_present_index` are methods of a view, and
the chain they open holds the view until it ends. A later step of the chain
owns the value the step before it made. `Values::item`, `get`, `iter`
and `skip` lend slots for the lifetime of their owner. Use `.to_any()` on
a view to keep it, or `Any::argument` for an owned argument that defaults
to `undefined`. [Borrowing and remaining work](../../todo/087-reduce-rc-clone.md)

`ViewAny<'a>` is a value seen where it lives, with nothing owned: the
sixteen bytes of a value an owner keeps, or of a constant. It is `Copy` and
has nothing to drop. `Any::view`, `Any::view_argument`, `Values::view` and
`ViewAny::constant` make one. `dot(Index)` reads a property as another view
with the lifetime of the first: values are immutable and acyclic, so what a
container holds lives as long as the container. It answers what
`dot_index(key).end()` answers, and throws on a nullish receiver as that
does: the two share the rules of a read, and differ in the form of the
answer. `to_any()` is the one place a view counts a reference.
`try_string`, `try_bigint`, `try_object`, `try_array` and `try_function`
answer a view of one type, `ViewString<'a>` and the like. [View](./view.rs)

`Number` wraps an `f64` and canonicalizes NaNs at construction, including
results from arithmetic. Its methods implement ECMAScript operations such as
`Number.isNaN` (`is_nan`), `ToInt32` (`to_int32`) and exponentiation (`pow`).
[Number](./number/mod.rs)

## EDAG

The EDAG is VM-agnostic and is the stable, serializable representation of functions
(see [`spec/design/serialization.md`](../../../../spec/design/serialization.md)).
The Rust compiler lowers EDAG to code that uses the concrete VM. The following
sketch illustrates a possible Rust expression-building API. The low-level
eDSL and its L0 value interface can evolve independently of Rust's in-memory
value layout. [L0 design](../../../../doc/sasha-gil/wasm/l0-design.md)

```rust
/// ```
/// let t = true.to_expression();
/// let n = 5.0.to_expression();
/// let m = t + n;
/// ```
struct Expression {}

trait ToExpression {
    fn to_expression(self) -> Expression;
}

impl ToExpression for bool {}
impl ToExpression for f64 {}

impl ToExpression for &[u16] {}
impl ToExpression for &str {}

impl ToExpression for &[Expression] {}
impl ToExpression for &[(Expression, Expression)] {}

//...

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators

impl Add for Expression {}
impl Mul for Expression {}
// ...

impl Expression {
    fn arg(n: u32) -> Expression;
    /// `self === b`
    /// Note: we can't use `trait PartialEq` because it returns `bool` but we need Expression.
    fn eq(self, b: Expression) -> Expression;
    /// `self ? a : b`
    fn if_(self, a: Expression, b: Expression) -> Expression;
    /// `self[name]`
    fn property(self, name: Expression) -> Expression;
    /// `self(...a)`
    fn call(self, a: impl IntoIterator<Item = Expression>) -> Expression;
    /// `self[property](...a)`
    fn propertyCall(self, property: Expression, a: impl IntoIterator<Item = Expression>);
    // ...

    /// Creates a function from the expression.
    fn function(self, length: u32, name: Expression) -> Expression;
    /// 
    fn recursive(f: FnOnce(self) -> Expression) -> Expression;

    /// Should panic if the expression is not computable, for example, if it depends on arg
    fn compute(self) -> Any;
}
```
