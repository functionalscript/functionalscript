mod add;
mod and;
mod bitand;
mod bitor;
mod bitxor;
mod call;
mod conditional;
mod div;
mod dot;
mod get_iterator;
mod in_;
#[cfg(test)]
pub(super) mod inspection_test;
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
    Array, BigInt, Function, Number, Object, String, ToAny,
    dispatch::Dispatch,
    error,
    internal::value::{self, Internal, Type},
    member_access::non_nullish_receiver,
    nullish::Nullish,
    numeric::Numeric,
    numeric_coercion,
    primitive::Primitive,
    primitive_coercion::ToPrimitivePreferredType,
    storage,
};

/// A NaNVM value. Its `PartialEq` implements JavaScript strict equality (`===`).
///
/// ```
/// use nanvm_lib::vm::{Any, Array, Module, String, ToAny, ToArray, ToObject, exports};
///
/// fn module() -> Any {
///     let items: Array = [true.to_any(), String::from_utf8("hello").into()].to_array();
///     [(String::from_utf8("items"), items.to_any())].to_object().to_any()
/// }
///
/// let entry: Module = module;
/// let items = exports(entry).own_property(&String::from_utf8("items")).unwrap();
/// assert!(items.is_array());
/// assert_eq!(items.to_json().unwrap(), r#"[true,"hello"]"#);
/// ```
#[repr(transparent)]
pub struct Any(Internal);

/// A value taken apart by its type: what [`Any::unpack`] answers.
pub enum Unpacked {
    Nullish(Nullish),
    Boolean(bool),
    Number(Number),
    String(String),
    BigInt(BigInt),
    Object(Object),
    Array(Array),
    Function(Function),
}

/// A value seen by its type: what [`Any::unpack_ref`] answers.
#[derive(Clone, Copy)]
pub enum Ref<'a> {
    Nullish(Nullish),
    Boolean(bool),
    Number(Number),
    String(&'a String),
    BigInt(&'a BigInt),
    Object(&'a Object),
    Array(&'a Array),
    Function(&'a Function),
}

/// A value of one type under that type's name: the same sixteen bytes, so
/// the way to an `Any` and back is a copy.
///
/// # Safety
///
/// The type is `repr(transparent)` over an `Any` whose type is `TYPE`.
pub(in crate::vm) unsafe trait Typed: Sized {
    const TYPE: Type;
}

impl Clone for Any {
    #[inline]
    fn clone(&self) -> Self {
        #[cfg(test)]
        inspection_test::record_clone();
        if self.0.is_dyn() {
            // SAFETY: a counted value points at a live block.
            unsafe { value::retain(self.0.ptr()) };
        }
        Self(self.0)
    }
}

impl Drop for Any {
    #[inline]
    fn drop(&mut self) {
        if self.0.is_dyn() {
            // SAFETY: a counted value holds one reference to a live block,
            // and gives it up here.
            unsafe { release(self.0) };
        }
    }
}

/// Out of line: a value's last use is in thousands of places of compiled
/// code, and each of them holds one test and this call.
///
/// # Safety
///
/// `v` is counted, and the caller gives up one reference to its block.
#[inline(never)]
unsafe fn release(v: Internal) {
    // SAFETY: by the caller's contract, and a block nothing keeps is destroyed once.
    unsafe {
        if value::release(v.ptr()) {
            storage::destroy(v);
        }
    }
}

/// `===`. A number, a string and a bigint are equal by their value. Every
/// other value is equal to itself alone, and is the same sixteen bytes
/// wherever it is: `undefined`, `null` and a boolean have nothing else, and
/// an object, an array and a function are what they point at.
impl PartialEq for Any {
    #[inline]
    fn eq(&self, other: &Self) -> bool {
        match (self.unpack_ref(), other.type_()) {
            (Ref::Number(a), Type::Number) => f64::from(a) == f64::from_bits(other.0.bits()),
            (Ref::String(a), Type::String) => Some(a) == other.typed_ref(),
            (Ref::BigInt(a), Type::BigInt) => Some(a) == other.typed_ref(),
            _ => self.0.same(other.0),
        }
    }
}

impl From<Unpacked> for Any {
    fn from(value: Unpacked) -> Self {
        match value {
            Unpacked::Nullish(v) => v.into(),
            Unpacked::Boolean(v) => v.into(),
            Unpacked::Number(v) => v.into(),
            Unpacked::String(v) => v.into(),
            Unpacked::BigInt(v) => v.into(),
            Unpacked::Object(v) => v.into(),
            Unpacked::Array(v) => v.into(),
            Unpacked::Function(v) => v.into(),
        }
    }
}

impl Any {
    /// A value of these sixteen bytes.
    ///
    /// # Safety
    ///
    /// `v` is a valid value, and if it is counted the caller hands over one
    /// reference to its block.
    pub(in crate::vm) const unsafe fn from_internal(v: Internal) -> Self {
        Self(v)
    }

    /// The value's sixteen bytes, which it goes on keeping.
    pub(in crate::vm) const fn internal(&self) -> Internal {
        self.0
    }

    /// The value's sixteen bytes and, if it is counted, its reference.
    pub(in crate::vm) const fn into_internal(self) -> Internal {
        let v = self.0;
        core::mem::forget(self);
        v
    }

    pub(in crate::vm) const fn type_(&self) -> Type {
        self.0.type_()
    }

    /// A value of one type as an `Any`: a copy.
    pub(in crate::vm) fn from_typed<T: Typed>(v: T) -> Self {
        let v = core::mem::ManuallyDrop::new(v);
        // SAFETY: `T` is transparent over an `Any`, and the read moves it out.
        unsafe { core::ptr::read(core::ptr::from_ref(&*v).cast::<Any>()) }
    }

    /// The value under its type's name, or the value back if it is of
    /// another type: a copy either way.
    pub(in crate::vm) fn typed<T: Typed>(self) -> Result<T, Self> {
        if self.type_() != T::TYPE {
            return Err(self);
        }
        let v = core::mem::ManuallyDrop::new(self);
        // SAFETY: `T` is transparent over an `Any` of this type, and the read moves it out.
        Ok(unsafe { core::ptr::read(core::ptr::from_ref(&*v).cast::<T>()) })
    }

    /// The borrowed value under its type's name, if it is of that type.
    pub(in crate::vm) fn typed_ref<T: Typed>(&self) -> Option<&T> {
        // SAFETY: `T` is transparent over an `Any` of this type.
        (self.type_() == T::TYPE).then(|| unsafe { &*core::ptr::from_ref(self).cast::<T>() })
    }

    /// The value taken apart by its type.
    #[inline]
    pub fn unpack(self) -> Unpacked {
        // SAFETY: each arm names the type the value is of.
        unsafe fn typed<T: Typed>(v: Any) -> T {
            let v = core::mem::ManuallyDrop::new(v);
            // SAFETY: by the caller.
            unsafe { core::ptr::read(core::ptr::from_ref(&*v).cast::<T>()) }
        }
        // SAFETY: each arm names the type the value is of.
        unsafe {
            match self.type_() {
                Type::Undefined => Unpacked::Nullish(Nullish::Undefined),
                Type::Null => Unpacked::Nullish(Nullish::Null),
                Type::Boolean => Unpacked::Boolean(self.0.bits() != 0),
                Type::Number => Unpacked::Number(Number::from_canonical_bits(self.0.bits())),
                Type::String => Unpacked::String(typed(self)),
                Type::BigInt => Unpacked::BigInt(typed(self)),
                Type::Object => Unpacked::Object(typed(self)),
                Type::Array => Unpacked::Array(typed(self)),
                Type::Function => Unpacked::Function(typed(self)),
            }
        }
    }

    /// The value seen by its type.
    #[inline]
    pub fn unpack_ref(&self) -> Ref<'_> {
        fn typed<T: Typed>(v: &Any) -> &T {
            // SAFETY: the caller's arm names the type the value is of.
            unsafe { &*core::ptr::from_ref(v).cast::<T>() }
        }
        match self.type_() {
            Type::Undefined => Ref::Nullish(Nullish::Undefined),
            Type::Null => Ref::Nullish(Nullish::Null),
            Type::Boolean => Ref::Boolean(self.0.bits() != 0),
            Type::Number => Ref::Number(Number::from_canonical_bits(self.0.bits())),
            Type::String => Ref::String(typed(self)),
            Type::BigInt => Ref::BigInt(typed(self)),
            Type::Object => Ref::Object(typed(self)),
            Type::Array => Ref::Array(typed(self)),
            Type::Function => Ref::Function(typed(self)),
        }
    }

    pub fn is_function(&self) -> bool {
        self.type_() == Type::Function
    }

    pub fn is_array(&self) -> bool {
        self.type_() == Type::Array
    }

    /// `undefined`.
    pub const fn undefined() -> Self {
        Self(Internal::scalar(Type::Undefined, 0))
    }

    /// Whether the value is `undefined` or `null`.
    pub fn is_nullish(&self) -> bool {
        matches!(self.type_(), Type::Undefined | Type::Null)
    }

    /// Whether the value is `undefined`.
    pub fn is_undefined(&self) -> bool {
        self.type_() == Type::Undefined
    }

    /// `None` for `undefined`, `Some(self)` for every other value, `null`
    /// included: the argument an optional parameter was passed, if it was
    /// passed one. Borrows to inspect, then returns the owned value.
    pub fn defined(self) -> Option<Self> {
        (!self.is_undefined()).then_some(self)
    }

    /// Unary plus is nothing but coercion to number.
    /// <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Unary_plus>
    /// <https://tc39.es/ecma262/#sec-unary-plus-operator>
    pub fn unary_plus(self) -> Any {
        self.to_number().to_any()
    }

    /// `Number(value)`: `ToNumeric` of the value, a bigint converted to the
    /// nearest number and anything else as `unary_plus` has it. They differ in
    /// the bigint alone: `+1n` throws, `Number(1n)` is `1`.
    /// <https://tc39.es/ecma262/#sec-number-constructor-number-value>
    pub fn number(self) -> Any {
        self.number_value().to_any()
    }

    /// The result of `Number(value)` for a computed property key. Unlike
    /// `ToNumber`, the explicit cast also accepts a BigInt.
    pub fn number_value(self) -> Number {
        match self.to_numeric() {
            Numeric::Number(n) => n,
            Numeric::BigInt(b) => b.to_number(),
        }
    }

    /// `BigInt(value)`: ordinary primitive conversion with the number hint,
    /// then an exact integer conversion. This is an operator, not a value.
    /// <https://tc39.es/ecma262/#sec-bigint-constructor>
    pub fn bigint(self) -> Any {
        if self.is_function() {
            // Function source cannot be a StringIntegerLiteral.
            crate::vm::throw(error::string_to_bigint());
        }
        self.coerce(ToPrimitivePreferredType::Number, Primitive::into_bigint)
            .to_any()
    }

    /// `**`. Not a `core::ops` trait — Rust has no operator for
    /// exponentiation, so this is a plain method, the same as `unary_plus`.
    pub fn pow(self, rhs: Self) -> Self {
        self.numeric_op(rhs, Numeric::pow)
    }

    /// `~`. Not a `core::ops` trait — `Not` is already claimed by this
    /// type's own logical `!` (`any/not.rs`) — so this is a plain method,
    /// the same as `unary_plus`/`pow`.
    /// <https://tc39.es/ecma262/#sec-bitwise-not-operator>
    pub fn bitwise_not(self) -> Self {
        self.to_numeric().bitwise_not().into()
    }

    /// `>>>`. Not a `core::ops` trait — Rust has no unsigned-right-shift
    /// operator — so this is a plain method, the same as `pow`/`bitwise_not`.
    /// <https://tc39.es/ecma262/#sec-unsigned-right-shift-operator>
    pub fn unsigned_right_shift(self, rhs: Self) -> Self {
        self.numeric_op(rhs, Numeric::unsigned_right_shift)
    }

    /// The shape every numeric binary operator shares: `ToNumeric` of the
    /// left operand, then of the right, then `op` on the two (`+` once it
    /// has ruled out a string concatenation).
    /// <https://tc39.es/ecma262/#sec-applystringornumericbinaryoperator>
    fn numeric_op(self, rhs: Self, op: impl FnOnce(Numeric, Numeric) -> Numeric) -> Self {
        op(self.to_numeric(), rhs.to_numeric()).into()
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
    pub fn entry(self, key: Self) -> Self {
        self.own_entry(key).unwrap_or_else(Any::undefined)
    }

    /// The `hasEntry` helper: whether the enumerable own property `key`
    /// names is there, `true` for an entry holding `undefined`, which
    /// [`Any::entry`] reads as none, the receiver and the key treated as
    /// `entry` treats them, so a nullish receiver throws and a key converts
    /// first (`spec/property-access/entries/README.md`).
    pub fn has_entry(self, key: Self) -> bool {
        self.own_entry(key).is_some()
    }

    /// The enumerable own property `key` names, or `None`: what `entry` and
    /// `has_entry` share, the receiver checked before the key is converted.
    fn own_entry(self, key: Self) -> Option<Self> {
        non_nullish_receiver(&self);
        let key = key.to_string();
        match self.unpack_ref() {
            Ref::Object(o) => o.own_property(&key),
            Ref::Array(a) => a.entry(&key),
            Ref::String(s) => s.entry(&key),
            _ => None,
        }
    }

    /// Same as `Number.isNaN` in ECMAScript.
    pub fn is_nan(&self) -> bool {
        matches!(self.unpack_ref(), Ref::Number(n) if n.is_nan())
    }

    pub fn to_string(self) -> String {
        self.coerce(ToPrimitivePreferredType::String, Primitive::into_string)
    }

    /// `ToString` where the algorithm discards the result: its throws still
    /// happen, and an object with its own `toString` is still refused, but a
    /// function's text, which cannot throw and is never read here, is not
    /// needed — so `[].join(f)` answers `""`, as it does in JavaScript
    /// (`nanvm/lib/todo/to-primitive.md`, Stage 1). An array converts
    /// through its elements alone, since it owns no `toString`, so a
    /// function inside one is skipped too: `[].join([f])` is `""`.
    pub fn to_string_unused(self) {
        match self.unpack() {
            Unpacked::Function(_) => (),
            Unpacked::Array(a) => a.into_iter().for_each(Self::to_string_unused),
            value => {
                Self::from(value).to_string();
            }
        }
    }

    pub fn to_number(self) -> Number {
        if self.is_function() {
            // Function source produces NaN even when its text is unavailable.
            return Number::NAN;
        }
        self.coerce(ToPrimitivePreferredType::Number, Primitive::into_number)
    }

    pub fn to_numeric(self) -> Numeric {
        // https://tc39.es/ecma262/#sec-tonumeric
        // A function's primitive, its text, is a string and not a bigint, so
        // its `ToNumber` answers without converting it.
        if self.is_function() {
            return Numeric::Number(Number::NAN);
        }
        self.coerce(
            ToPrimitivePreferredType::Number,
            numeric_coercion::to_numeric,
        )
    }

    /// Convert primitive variants directly and consult ToPrimitive for containers.
    fn coerce<T>(self, hint: ToPrimitivePreferredType, convert: impl FnOnce(Primitive) -> T) -> T {
        match self.unpack() {
            Unpacked::Nullish(value) => convert(Primitive::Nullish(value)),
            Unpacked::Boolean(value) => convert(Primitive::Boolean(value)),
            Unpacked::Number(value) => convert(Primitive::Number(value)),
            Unpacked::String(value) => convert(Primitive::String(value)),
            Unpacked::BigInt(value) => convert(Primitive::BigInt(value)),
            value => convert(Self::from(value).to_primitive(Some(hint))),
        }
    }

    pub(crate) fn dispatch<T: Dispatch>(self, o: T) -> T::Result {
        match self.unpack() {
            Unpacked::Nullish(v) => o.nullish(v),
            Unpacked::Boolean(v) => o.bool(v),
            Unpacked::Number(v) => o.number(v),
            Unpacked::String(v) => o.string(v),
            Unpacked::BigInt(v) => o.bigint(v),
            Unpacked::Object(v) => o.object(v),
            Unpacked::Array(v) => o.array(v),
            Unpacked::Function(v) => o.function(v),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Nullish, String, ToAny, ToArray, ToObject, error};

    /// The receiver is checked before the key is converted (see `entry`'s
    /// own doc comment), so a nullish receiver throws the nullish
    /// `TypeError` whatever the key is — a `throws` expectation alone
    /// could not tell the two orders apart, so this compares the error.
    #[test]
    fn entry_nullish_receiver_outranks_the_key() {
        let key = (1f64).to_any();
        crate::vm::test::assert_throws(
            || Nullish::Null.to_any().entry(key.clone()),
            error::nullish_to_object(),
        );
        crate::vm::test::assert_throws(|| Any::undefined().entry(key), error::nullish_to_object());
    }

    /// The key converts as `ToPropertyKey` converts it: a number names the
    /// entry its decimal spelling names, `-0` the entry `"0"` does.
    #[test]
    fn entry_converts_the_key() {
        let o = [(String::from_utf8("1"), 42.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            o.clone().entry(String::from_utf8("1").into()),
            42.0.to_any()
        );
        assert_eq!(o.clone().entry(1.0.to_any()), 42.0.to_any());
        assert_eq!(o.entry(String::from_utf8("01").into()), Any::undefined());
        let z = [(String::from_utf8("0"), 7.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(z.entry((-0.0f64).to_any()), 7.0.to_any());
    }

    /// `has_entry` is the presence beside the value: `true` for an entry holding
    /// `undefined`, `false` for none, a `length` or anything of a function,
    /// with `entry`'s throws for a nullish receiver and a key whose
    /// conversion throws.
    #[test]
    fn has_entry_is_the_presence() {
        let o = [
            (String::from_utf8("u"), Any::undefined()),
            (String::from_utf8("1"), 42.0.to_any()),
        ]
        .to_object()
        .to_any();
        assert!(o.clone().has_entry(String::from_utf8("u").into()));
        assert!(!o.clone().has_entry(String::from_utf8("v").into()));
        assert!(o.clone().has_entry(1.0.to_any()));
        assert!(!o.has_entry(String::from_utf8("toString").into()));
        let a = [7.0.to_any()].to_array().to_any();
        assert!(a.clone().has_entry(String::from_utf8("0").into()));
        assert!(!a.has_entry(String::from_utf8("length").into()));
        let s: Any = String::from_utf8("ab").into();
        assert!(s.clone().has_entry(1.0.to_any()));
        assert!(!s.has_entry(String::from_utf8("length").into()));
        assert!(!5.0.to_any().has_entry(String::from_utf8("0").into()));
        crate::vm::test::assert_throws(
            || {
                Nullish::Null
                    .to_any()
                    .has_entry(String::from_utf8("x").into())
            },
            error::nullish_to_object(),
        );
    }

    /// An entry holding `undefined` reads as none does, `undefined`, and
    /// `has_entry` is what tells the two apart.
    #[test]
    fn entry_holds_undefined() {
        let o = [(String::from_utf8("u"), Any::undefined())]
            .to_object()
            .to_any();
        assert_eq!(
            o.clone().entry(String::from_utf8("u").into()),
            Any::undefined()
        );
        assert_eq!(
            o.clone().entry(String::from_utf8("v").into()),
            Any::undefined()
        );
        assert!(o.clone().has_entry(String::from_utf8("u").into()));
        assert!(!o.has_entry(String::from_utf8("v").into()));
    }

    /// An array's and a string's elements are entries and their `length`
    /// is not; a function has none, and neither has any other primitive.
    #[test]
    fn entry_reads_elements_and_no_length() {
        let a = [7.0.to_any(), 8.0.to_any()].to_array().to_any();
        assert_eq!(a.clone().entry(1.0.to_any()), 8.0.to_any());
        assert_eq!(a.clone().entry(String::from_utf8("1").into()), 8.0.to_any());
        assert_eq!(
            a.clone().entry(String::from_utf8("2").into()),
            Any::undefined()
        );
        assert_eq!(
            a.entry(String::from_utf8("length").into()),
            Any::undefined()
        );
        let s: Any = String::from_utf8("ab").into();
        assert_eq!(s.clone().entry(1.0.to_any()), String::from_utf8("b").into());
        assert_eq!(
            s.entry(String::from_utf8("length").into()),
            Any::undefined()
        );
        assert_eq!(
            true.to_any().entry(String::from_utf8("0").into()),
            Any::undefined()
        );
        assert_eq!(
            5.0.to_any().entry(String::from_utf8("0").into()),
            Any::undefined()
        );
    }

    /// `undefined` and `null` are nullish, and nothing else is: not the
    /// falsy values, which `??` returns unchanged, nor an empty container.
    #[test]
    fn is_nullish() {
        assert_eq!(Any::undefined(), Nullish::Undefined.to_any());
        assert!(Any::undefined().is_nullish());
        assert!(Nullish::Null.to_any().is_nullish());
        for v in [
            false.to_any(),
            0.0.to_any(),
            f64::NAN.to_any(),
            String::from_utf8("").into(),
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
        assert!(Any::undefined().is_undefined());
        assert!(!Nullish::Null.to_any().is_undefined());
        assert_eq!(Any::undefined().defined(), None);
        for v in [
            Nullish::Null.to_any(),
            false.to_any(),
            0.0.to_any(),
            String::from_utf8("").into(),
            [].to_array().to_any(),
            [].to_object().to_any(),
        ] {
            assert!(!v.is_undefined());
            assert_eq!(v.clone().defined(), Some(v));
        }
    }
}
