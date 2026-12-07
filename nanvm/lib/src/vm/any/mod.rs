mod add;
mod and;
mod bitand;
mod bitor;
mod bitxor;
mod call;
mod conditional;
mod div;
mod dot;
mod from;
mod get_iterator;
#[cfg(test)]
mod inspection_test;
mod instanceof_;
mod mul;
mod neg;
mod not;
mod nullish_coalescing;
mod object_spread;
mod option_call;
mod or;
mod partial_eq;
mod relational;
mod rem;
mod shl;
mod shr;
mod sub;
mod to_json;
mod typeof_;

pub mod to_any;

pub use instanceof_::Constructor;
pub use to_json::JsonError;

use crate::vm::{
    IVm, Number, String, ToAny, Unpacked, bigint_coercion::BigIntCoercion, dispatch::Dispatch,
    member_access::non_nullish_receiver, nullish::Nullish, number_coercion::NumberCoercion,
    numeric::Numeric, numeric_coercion, primitive_coercion::ToPrimitivePreferredType,
    primitive_dispatch::ViaPrimitive, string_coercion::StringCoercion,
};

/// A NaNVM value. In a type annotation or a function signature, `Any`
/// uses the production VM.
///
/// ```
/// use nanvm_lib::vm::{Any, Array, Module, ToAny, ToArray, ToObject, exports};
///
/// fn module() -> Result<Any, Any> {
///     let items: Array = [true.to_any(), "hello".into()].to_array();
///     Ok([("items".into(), items.to_any())].to_object().to_any())
/// }
///
/// let entry: Module = module;
/// let items = exports(entry)?.own_property(&"items".into()).unwrap();
/// assert_eq!(items.to_json().unwrap(), r#"[true,"hello"]"#);
/// # Ok::<(), Any>(())
/// ```
#[derive(Clone)]
pub struct Any<A: IVm = crate::naive::Naive>(A);

// Keep the concrete value's inline footprint visible as its representation evolves.
#[cfg(target_pointer_width = "64")]
const _: () = assert!(size_of::<Any>() == 40);

#[cfg(target_pointer_width = "32")]
const _: () = {
    // Linux i686 aligns f64 to 4 bytes. Windows i686 and wasm32 align it to 8.
    let expected = if align_of::<f64>() == 4 { 20 } else { 24 };
    assert!(size_of::<Any>() == expected);
};

impl<A: IVm> Any<A> {
    /// `undefined`.
    pub fn undefined() -> Self {
        Nullish::Undefined.to_any()
    }

    /// Whether `self` is `undefined` or `null`, inspecting its borrowed
    /// representation. A caller that already holds the `Unpacked` asks it
    /// instead and keeps its single conversion.
    pub fn is_nullish(&self) -> bool {
        self.with_unpacked(Unpacked::is_nullish)
    }

    /// `None` for `undefined`, `Some(self)` for every other value, `null`
    /// included: the argument an optional parameter was passed, if it was
    /// passed one. Borrows to inspect, then returns the owned value.
    pub fn defined(self) -> Option<Self> {
        (!self.with_unpacked(Unpacked::is_undefined)).then_some(self)
    }

    /// Unary plus is nothing but coercion to number.
    /// We use unary_plus as ECMAScript unary plus operator, and we use coerce_to_number for
    /// internals in places where ECMAScript's abstract function ToNumber is needed, and also when
    /// we need Result<Number, Any<A>> result type; here unary_plus returns Result<Any<A>, Any<A>> to
    /// match public API type of unary plus operator.
    /// <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Unary_plus>
    /// <https://tc39.es/ecma262/#sec-unary-plus-operator>
    pub fn unary_plus(self) -> Result<Any<A>, Any<A>> {
        self.to_number().map(ToAny::to_any)
    }

    /// `Number(value)`: `ToNumeric` of the value, a bigint converted to the
    /// nearest number and anything else as `unary_plus` has it. They differ in
    /// the bigint alone: `+1n` throws, `Number(1n)` is `1`.
    /// <https://tc39.es/ecma262/#sec-number-constructor-number-value>
    pub fn number(self) -> Result<Any<A>, Any<A>> {
        Ok(match self.to_numeric()? {
            Numeric::Number(n) => n,
            Numeric::BigInt(b) => b.to_number(),
        }
        .to_any())
    }

    /// `BigInt(value)`: ordinary primitive conversion with the number hint,
    /// then an exact integer conversion. This is an operator, not a value.
    /// <https://tc39.es/ecma262/#sec-bigint-constructor>
    pub fn bigint(self) -> Result<Any<A>, Any<A>> {
        self.dispatch(ViaPrimitive(BigIntCoercion))
            .map(ToAny::to_any)
    }

    /// `**`. Not a `core::ops` trait — Rust has no operator for
    /// exponentiation, so this is a plain method, the same as `unary_plus`.
    pub fn pow(self, rhs: Self) -> Result<Self, Self> {
        self.numeric_op(rhs, Numeric::pow)
    }

    /// `~`. Not a `core::ops` trait — `Not` is already claimed by this
    /// type's own logical `!` (`any/not.rs`) — so this is a plain method,
    /// the same as `unary_plus`/`pow`.
    /// <https://tc39.es/ecma262/#sec-bitwise-not-operator>
    pub fn bitwise_not(self) -> Result<Self, Self> {
        Ok(Unpacked::from(self.to_numeric()?.bitwise_not()?).into())
    }

    /// `>>>`. Not a `core::ops` trait — Rust has no unsigned-right-shift
    /// operator — so this is a plain method, the same as `pow`/`bitwise_not`.
    /// <https://tc39.es/ecma262/#sec-unsigned-right-shift-operator>
    pub fn unsigned_right_shift(self, rhs: Self) -> Result<Self, Self> {
        self.numeric_op(rhs, Numeric::unsigned_right_shift)
    }

    /// The shape every numeric binary operator shares: `ToNumeric` of the
    /// left operand, then of the right, then `op` on the two (`+` once it
    /// has ruled out a string concatenation).
    /// <https://tc39.es/ecma262/#sec-applystringornumericbinaryoperator>
    fn numeric_op(
        self,
        rhs: Self,
        op: impl FnOnce(Numeric<A>, Numeric<A>) -> Result<Numeric<A>, Self>,
    ) -> Result<Self, Self> {
        Ok(Unpacked::from(op(self.to_numeric()?, rhs.to_numeric()?)?).into())
    }

    /// The `entry` helper, `(a, b) => { const x =
    /// Object.getOwnPropertyDescriptor(a, b); return x?.enumerable ? x.value :
    /// undefined; }`, as a method: the value of the enumerable own property
    /// the key names — an `Object`'s field (`Object::own_property`), an
    /// `Array`'s element or a `String`'s code unit by its canonical index
    /// string (`Array::entry`, `String::entry`) — and `undefined` for none,
    /// an entry holding `undefined` included, which [`Any::has_entry`] tells
    /// apart, and for nothing a value owns without enumerating it — never a
    /// `length`, and nothing of a function. No getter invocation and no
    /// prototype chain (`nanvm-lib` objects have no `__proto__` to walk in
    /// the first place). Not a `core::ops` trait — no Rust operator fits a
    /// keyed property lookup — so this is a plain method, the same as
    /// `pow`/`bitwise_not`/`unsigned_right_shift`.
    ///
    /// The receiver is checked before the key is converted
    /// (`member_access::non_nullish_receiver`), so a nullish receiver
    /// throws regardless of what the key is, and a key whose conversion
    /// throws does so under a receiver that is not. The key converts as
    /// `ToPropertyKey` converts it, which is `to_string` here, the language
    /// having no symbols: `0` and `"0"` name one entry, and an object
    /// converts through its own `toString`. A `Number`, `Boolean` or
    /// `BigInt` receiver owns no entry and answers `undefined`, as every
    /// absent key does.
    pub fn entry(self, key: Self) -> Result<Self, Self> {
        Ok(self.own_entry(key)?.unwrap_or_else(Any::undefined))
    }

    /// The `hasEntry` helper: whether the enumerable own property `key`
    /// names is there, `true` for an entry holding `undefined`, which
    /// [`Any::entry`] reads as none, the receiver and the key treated as
    /// `entry` treats them, so a nullish receiver throws and a key converts
    /// first (`spec/property-access/entries/README.md`).
    pub fn has_entry(self, key: Self) -> Result<bool, Self> {
        Ok(self.own_entry(key)?.is_some())
    }

    /// The enumerable own property `key` names, or `None`: what `entry` and
    /// `has_entry` share, the receiver checked before the key is converted.
    fn own_entry(self, key: Self) -> Result<Option<Self>, Self> {
        let unpacked = non_nullish_receiver(self)?;
        let key = key.to_string()?;
        Ok(match unpacked {
            Unpacked::Object(o) => o.own_property(&key),
            Unpacked::Array(a) => a.entry(&key),
            Unpacked::String(s) => s.entry(&key),
            _ => None,
        })
    }

    /// Same as `Number.isNaN` in ECMAScript.
    pub fn is_nan(&self) -> bool {
        self.with_unpacked(|v| matches!(v, Unpacked::Number(n) if n.is_nan()))
    }

    pub fn to_string(self) -> Result<String<A>, Any<A>> {
        self.dispatch(ViaPrimitive(StringCoercion))
    }

    /// `ToString` where the algorithm discards the result: its throws still
    /// happen, and an object with its own `toString` is still refused, but a
    /// function's text, which cannot throw and is never read here, is not
    /// needed — so `[].join(f)` answers `""`, as it does in JavaScript
    /// (`nanvm/lib/todo/to-primitive.md`, Stage 1). An array converts
    /// through its elements alone, since it owns no `toString`, so a
    /// function inside one is skipped too: `[].join([f])` is `""`.
    pub fn to_string_unused(self) -> Result<(), Any<A>> {
        match self.clone().into() {
            Unpacked::Function(_) => Ok(()),
            Unpacked::Array(a) => a.into_iter().try_for_each(Self::to_string_unused),
            _ => self.to_string().map(|_| ()),
        }
    }

    pub fn to_number(self) -> Result<Number, Any<A>> {
        self.dispatch(ViaPrimitive(NumberCoercion))
    }

    /// Never fails, unlike `to_number`/`to_string`/`to_numeric` — `ToBoolean`
    /// inspects the operand's type directly and never calls `ToPrimitive`.
    pub fn to_boolean(&self) -> bool {
        self.with_unpacked(Unpacked::to_boolean)
    }

    pub fn to_numeric(self) -> Result<Numeric<A>, Any<A>> {
        // https://tc39.es/ecma262/#sec-tonumeric
        // A function's primitive, its text, is a string and not a bigint, so
        // its `ToNumber` answers without converting it.
        if self.with_unpacked(|v| matches!(v, Unpacked::Function(_))) {
            return Ok(Numeric::Number(self.to_number()?));
        }
        numeric_coercion::to_numeric(self.to_primitive(Some(ToPrimitivePreferredType::Number))?)
    }

    fn dispatch<T: Dispatch<A>>(self, o: T) -> T::Result {
        self.0.to_unpacked().dispatch(o)
    }

    pub(crate) fn with_unpacked<R>(&self, f: impl FnOnce(&Unpacked<A>) -> R) -> R {
        self.0.with_unpacked(f)
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        naive::Naive,
        vm::{Any, Nullish, ToAny, ToArray, ToObject, Unpacked, error},
    };

    type A = Naive;

    /// The receiver is checked before the key is converted (see `entry`'s
    /// own doc comment), so a nullish receiver throws the nullish
    /// `TypeError` whatever the key is — a `throws` expectation alone
    /// could not tell the two orders apart, so this compares the error.
    #[test]
    fn entry_nullish_receiver_outranks_the_key() {
        let key = (1f64).to_any::<A>();
        assert_eq!(
            Nullish::Null.to_any::<A>().entry(key.clone()),
            Err(error::nullish_to_object())
        );
        assert_eq!(Any::undefined().entry(key), Err(error::nullish_to_object()));
    }

    /// The key converts as `ToPropertyKey` converts it: a number names the
    /// entry its decimal spelling names, `-0` the entry `"0"` does.
    #[test]
    fn entry_converts_the_key() {
        let o = [("1".into(), 42.0.to_any())].to_object().to_any::<A>();
        assert_eq!(o.clone().entry("1".into()), Ok(42.0.to_any()));
        assert_eq!(o.clone().entry(1.0.to_any()), Ok(42.0.to_any()));
        assert_eq!(o.entry("01".into()), Ok(Any::undefined()));
        let z = [("0".into(), 7.0.to_any())].to_object().to_any::<A>();
        assert_eq!(z.entry((-0.0f64).to_any()), Ok(7.0.to_any()));
    }

    /// `has_entry` is the presence beside the value: `true` for an entry holding
    /// `undefined`, `false` for none, a `length` or anything of a function,
    /// with `entry`'s throws for a nullish receiver and a key whose
    /// conversion throws.
    #[test]
    fn has_entry_is_the_presence() {
        let o = [("u".into(), Any::undefined()), ("1".into(), 42.0.to_any())]
            .to_object()
            .to_any::<A>();
        assert_eq!(o.clone().has_entry("u".into()), Ok(true));
        assert_eq!(o.clone().has_entry("v".into()), Ok(false));
        assert_eq!(o.clone().has_entry(1.0.to_any()), Ok(true));
        assert_eq!(o.has_entry("toString".into()), Ok(false));
        let a = [7.0.to_any()].to_array().to_any::<A>();
        assert_eq!(a.clone().has_entry("0".into()), Ok(true));
        assert_eq!(a.has_entry("length".into()), Ok(false));
        let s: Any<A> = "ab".into();
        assert_eq!(s.clone().has_entry(1.0.to_any()), Ok(true));
        assert_eq!(s.has_entry("length".into()), Ok(false));
        assert_eq!(5.0.to_any::<A>().has_entry("0".into()), Ok(false));
        assert_eq!(
            Nullish::Null.to_any::<A>().has_entry("x".into()),
            Err(error::nullish_to_object())
        );
    }

    /// An entry holding `undefined` reads as none does, `undefined`, and
    /// `has_entry` is what tells the two apart.
    #[test]
    fn entry_holds_undefined() {
        let o = [("u".into(), Any::undefined())].to_object().to_any::<A>();
        assert_eq!(o.clone().entry("u".into()), Ok(Any::undefined()));
        assert_eq!(o.clone().entry("v".into()), Ok(Any::undefined()));
        assert_eq!(o.clone().has_entry("u".into()), Ok(true));
        assert_eq!(o.has_entry("v".into()), Ok(false));
    }

    /// An array's and a string's elements are entries and their `length`
    /// is not; a function has none, and neither has any other primitive.
    #[test]
    fn entry_reads_elements_and_no_length() {
        let a = [7.0.to_any(), 8.0.to_any()].to_array().to_any::<A>();
        assert_eq!(a.clone().entry(1.0.to_any()), Ok(8.0.to_any()));
        assert_eq!(a.clone().entry("1".into()), Ok(8.0.to_any()));
        assert_eq!(a.clone().entry("2".into()), Ok(Any::undefined()));
        assert_eq!(a.entry("length".into()), Ok(Any::undefined()));
        let s: Any<A> = "ab".into();
        assert_eq!(s.clone().entry(1.0.to_any()), Ok("b".into()));
        assert_eq!(s.entry("length".into()), Ok(Any::undefined()));
        assert_eq!(true.to_any::<A>().entry("0".into()), Ok(Any::undefined()));
        assert_eq!(5.0.to_any::<A>().entry("0".into()), Ok(Any::undefined()));
    }

    /// `undefined` and `null` are nullish, and nothing else is: not the
    /// falsy values, which `??` returns unchanged, nor an empty container.
    #[test]
    fn is_nullish() {
        assert_eq!(Any::<A>::undefined(), Nullish::Undefined.to_any());
        assert!(Any::<A>::undefined().is_nullish());
        assert!(Nullish::Null.to_any::<A>().is_nullish());
        for v in [
            false.to_any::<A>(),
            0.0.to_any(),
            f64::NAN.to_any(),
            "".into(),
            [].to_array().to_any(),
            [].to_object().to_any(),
        ] {
            assert!(!v.is_nullish());
        }
    }

    /// `undefined` alone is absent: `null` and the falsy values are
    /// arguments that were passed, and come back unchanged.
    #[test]
    fn defined() {
        assert!(Unpacked::from(Any::<A>::undefined()).is_undefined());
        assert!(!Unpacked::from(Nullish::Null.to_any::<A>()).is_undefined());
        assert_eq!(Any::<A>::undefined().defined(), None);
        for v in [
            Nullish::Null.to_any::<A>(),
            false.to_any(),
            0.0.to_any(),
            "".into(),
            [].to_array().to_any(),
            [].to_object().to_any(),
        ] {
            assert!(!Unpacked::from(v.clone()).is_undefined());
            assert_eq!(v.clone().defined(), Some(v));
        }
    }
}
