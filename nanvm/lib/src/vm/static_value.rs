//! The constants of a program: values that have no owner and nothing to
//! count. A constant has the shape every value has, and points at data laid
//! out as a counted block lays it out, so the VM reads it as it reads a
//! value the program built: an array at its items, an object at its slots,
//! a string at its code units and a bigint at its words, each with its
//! length in the value.
//!
//! The address of that data is the constant's identity, so a `static` of
//! its own holds it. Data a constant only spells, such as `&[1, 2]` or a
//! string literal, has no address of its own: the compiler may place a copy
//! of it next to each constant that names it.

use crate::{
    sign::Sign,
    vm::{
        Any, Nullish, Number, StaticCode, ViewAny, ViewString,
        internal::value::{Internal, Ownership, Type},
        storage::{bigint::sign_index, object::Slot, string::form},
    },
};

/// A module constant. `Copy`, and kept by nothing: it is the program's own.
#[repr(transparent)]
#[derive(Clone, Copy)]
pub struct StaticAny(Internal);

// SAFETY: a constant points only at immutable data of the program.
unsafe impl Sync for StaticAny {}

/// One function for each type of constant.
impl StaticAny {
    pub const fn nullish(v: Nullish) -> Self {
        Self(Internal::scalar(
            match v {
                Nullish::Undefined => Type::Undefined,
                Nullish::Null => Type::Null,
            },
            0,
        ))
    }

    pub const fn boolean(v: bool) -> Self {
        Self(Internal::scalar(Type::Boolean, v as u64))
    }

    /// Every `NaN` becomes the one `NaN` a `Number` holds.
    pub const fn number(v: f64) -> Self {
        Self(Internal::scalar(Type::Number, Number::canonical_bits(v)))
    }

    /// A string constant as a constant of any type: a copy.
    pub const fn string(v: &'static StaticString) -> Self {
        Self(v.0)
    }

    /// A bigint constant as a constant of any type: a copy.
    pub const fn bigint(v: &'static StaticBigInt) -> Self {
        Self(v.0)
    }

    pub const fn array<const N: usize>(v: &'static StaticArray<N>) -> Self {
        assert!(N <= u32::MAX as usize);
        // SAFETY: `N` values that live as long as the program.
        Self(unsafe {
            Internal::pointer(
                Ownership::Static,
                Type::Array,
                0,
                N as u32,
                (&raw const v.items).cast(),
            )
        })
    }

    pub const fn object<const N: usize>(v: &'static StaticObject<N>) -> Self {
        assert!(N <= u32::MAX as usize);
        // SAFETY: `N` slots that live as long as the program.
        Self(unsafe {
            Internal::pointer(
                Ownership::Static,
                Type::Object,
                0,
                N as u32,
                (&raw const v.slots).cast(),
            )
        })
    }

    pub const fn function(v: &'static StaticFunction) -> Self {
        // SAFETY: a function descriptor that lives as long as the program.
        Self(unsafe {
            Internal::pointer(
                Ownership::Static,
                Type::Function,
                0,
                0,
                core::ptr::from_ref(v).cast(),
            )
        })
    }
}

impl StaticAny {
    pub(in crate::vm) const fn internal(self) -> Internal {
        self.0
    }

    /// The constant as a value: a copy, with nothing to count.
    pub const fn load(&self) -> Any {
        // SAFETY: a constant is a valid value that is not counted.
        unsafe { Any::from_internal(self.0) }
    }
}

/// A string constant: the value itself, which points at its code units and
/// holds their number.
///
/// Two literals of a program are equal exactly when they are one: their
/// content is not compared. Generated programs reuse canonical constants
/// to preserve string equality.
#[repr(transparent)]
#[derive(Clone, Copy)]
pub struct StaticString(Internal);

// SAFETY: a string constant points only at immutable units of the program.
unsafe impl Sync for StaticString {}

/// A string constant of the UTF-16 code units `units`, which a `static` of
/// its own holds: `static UNITS: [u16; 1] = [0xd800];`.
///
/// # Safety
///
/// The executable holds no other constant of the same string that a value
/// of this one can meet: two constants of one string compare as different
/// strings. Compiled programs reuse constants from [`super::known_strings`]
/// and declare each remaining literal once.
pub const unsafe fn utf16(units: &'static [u16]) -> StaticString {
    assert!(units.len() <= u32::MAX as usize);
    // SAFETY: `units` live as long as the program.
    StaticString(unsafe {
        Internal::pointer(
            Ownership::Static,
            Type::String,
            form::LITERAL_UTF16,
            units.len() as u32,
            units.as_ptr().cast(),
        )
    })
}

/// A string constant of the ASCII text `units`, one byte for each code
/// unit, which a `static` of its own holds: `static UNITS: [u8; 2] = *b"ab";`.
/// Refuses a byte of `0x80` or above, when the `static` it initializes is
/// compiled.
///
/// Generated programs must reuse a single constant for equal literals,
/// including entries already provided by [`super::known_strings`].
pub const fn ascii(units: &'static [u8]) -> StaticString {
    assert!(units.is_ascii());
    assert!(units.len() <= u32::MAX as usize);
    // SAFETY: `units` live as long as the program.
    StaticString(unsafe {
        Internal::pointer(
            Ownership::Static,
            Type::String,
            form::LITERAL_ASCII,
            units.len() as u32,
            units.as_ptr(),
        )
    })
}

impl StaticString {
    pub(in crate::vm) const fn internal(&self) -> Internal {
        self.0
    }

    /// The constant as a value: a copy.
    pub(in crate::vm) const fn any(&self) -> Any {
        StaticAny(self.0).load()
    }
}

/// A bigint constant: the value itself, which holds its sign and points at
/// a canonical little-endian magnitude with no high zero word. Zero has no
/// words and a positive sign. Made only by [`bigint`], for the reason a
/// [`StaticString`] is made only by its two functions.
#[repr(transparent)]
#[derive(Clone, Copy)]
pub struct StaticBigInt(Internal);

// SAFETY: a bigint constant points only at immutable words of the program.
unsafe impl Sync for StaticBigInt {}

impl StaticBigInt {
    /// The constant as a value: a copy.
    pub(in crate::vm) const fn any(&self) -> Any {
        StaticAny(self.0).load()
    }
}

/// A bigint constant of a sign and the canonical magnitude `words`, which a
/// `static` of its own holds: `static WORDS: [u64; 1] = [42];`.
///
/// # Safety
///
/// As [`utf16`]: the executable holds no other constant of the same
/// bigint that a value of this one can meet.
pub const unsafe fn bigint(sign: Sign, words: &'static [u64]) -> StaticBigInt {
    assert!(words.len() <= u32::MAX as usize);
    // SAFETY: `words` live as long as the program.
    StaticBigInt(unsafe {
        Internal::pointer(
            Ownership::Static,
            Type::BigInt,
            sign_index(sign),
            words.len() as u32,
            words.as_ptr().cast(),
        )
    })
}

/// An array constant. It holds its items as a counted block does after its
/// count, under the one type both are read as, and the word before them
/// gives the constant an address no other value has: two constants of
/// equal items, or of none, are two arrays. An array of none would
/// otherwise have no size, and no address of its own.
#[repr(C)]
pub struct StaticArray<const N: usize> {
    identity: u64,
    items: [ViewAny<'static>; N],
}

// SAFETY: the items are made of constants alone, which point only at
// immutable data of the program and count nothing.
unsafe impl<const N: usize> Sync for StaticArray<N> {}

impl<const N: usize> StaticArray<N> {
    /// Takes constants, not views: a view may be of a counted value, which
    /// a `static` cannot share between threads.
    pub const fn new(constants: [StaticAny; N]) -> Self {
        let mut items = [ViewAny::undefined(); N];
        let mut i = 0;
        while i < N {
            items[i] = ViewAny::constant(constants[i]);
            i += 1;
        }
        Self { identity: 0, items }
    }
}

/// An object constant: its own properties in VM enumeration order, with
/// unique keys, held as [`StaticArray`] holds its items: the slots of a
/// counted object, under the one type both are read as.
#[repr(C)]
pub struct StaticObject<const N: usize> {
    identity: u64,
    slots: [Slot<'static>; N],
}

// SAFETY: as `StaticArray`: the slots are made of constants alone.
unsafe impl<const N: usize> Sync for StaticObject<N> {}

impl<const N: usize> StaticObject<N> {
    pub const fn new(properties: [(&'static StaticString, StaticAny); N]) -> Self {
        let mut slots = [Slot {
            key: ViewString::literal(&super::known_strings::EMPTY),
            value: ViewAny::undefined(),
        }; N];
        let mut i = 0;
        while i < N {
            slots[i] = Slot {
                key: ViewString::literal(properties[i].0),
                value: ViewAny::constant(properties[i].1),
            };
            i += 1;
        }
        Self { identity: 0, slots }
    }
}

/// A module function whose code refers directly to its captured constants.
///
/// Aligned as a value is. A function points at the values it captured, and
/// a constant, which captured none, points here: where a 32-bit target
/// aligns the fields to four bytes, that would be no address of a value.
#[repr(align(8))]
pub struct StaticFunction {
    pub code: StaticCode,
    pub length: u32,
    pub text: Option<&'static StaticString>,
}

const _: () = assert!(align_of::<StaticFunction>() >= align_of::<StaticAny>());

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        common::sized_index::SizedIndex,
        vm::{
            Array, BigInt, ContainerWrapper, Function, IContainer, Object, String, ToAny, ToArray,
            ToString,
        },
    };

    #[test]
    fn a_constant_array_is_read_where_it_is() {
        static ITEMS: StaticArray<3> = StaticArray::new([
            StaticAny::number(10.0),
            StaticAny::number(20.0),
            StaticAny::number(30.0),
        ]);
        static OTHER: StaticArray<3> = StaticArray::new([
            StaticAny::number(10.0),
            StaticAny::number(20.0),
            StaticAny::number(30.0),
        ]);
        static EMPTY: StaticArray<0> = StaticArray::new([]);
        static OTHER_EMPTY: StaticArray<0> = StaticArray::new([]);

        let array = Array::from_static(&ITEMS);
        let another = array.clone();
        assert_eq!(array, another);
        assert_eq!(array, Array::from_static(&ITEMS));
        // Two constants of equal items, and two of none, are two arrays.
        assert_ne!(array, Array::from_static(&OTHER));
        assert_ne!(Array::from_static(&EMPTY), Array::from_static(&OTHER_EMPTY));
        assert_eq!(Array::from_static(&EMPTY).length(), 0);
        assert_eq!(array.length(), 3);
        assert!(array.get(3).is_none());

        assert_eq!(array.item(1), Any::from(20.0).view());
        another.with_item(2, |value| assert_eq!(value, &Any::from(30.0)));
        assert_eq!(
            array.as_slice(),
            ViewAny::slice(&[Any::from(10.0), Any::from(20.0), Any::from(30.0)])
        );

        let mut slots = array.clone().into_iter();
        assert_eq!(slots.nth(1), Some(Any::from(20.0)));
        assert_eq!(slots.count(), 1);
        assert_eq!(array.into_iter().last(), Some(Any::from(30.0)));
    }

    static CAPTURED: StaticArray<1> = StaticArray::new([StaticAny::number(42.0)]);
    static TEXT: [u8; 13] = *b"x => captured";
    static FUNCTION: StaticFunction = StaticFunction {
        code: |_, _| Array::from_static(&CAPTURED).to_any(),
        length: 1,
        text: Some(&ascii(&TEXT)),
    };
    static F: [u16; 1] = [0x66];
    static MODULE: StaticObject<1> =
        StaticObject::new([(&unsafe { utf16(&F) }, StaticAny::function(&FUNCTION))]);
    static EMPTY: StaticObject<0> = StaticObject::new([]);
    static OTHER_EMPTY: StaticObject<0> = StaticObject::new([]);

    #[test]
    fn load_module_and_call_captured_function() {
        let module = Object::from_static(&MODULE);
        let again = Object::from_static(&MODULE);
        assert_eq!(module, again);
        assert_eq!(module.property_at(0).0, String::from_utf8("f"));
        let f = Function::try_from(module.property_at(0).1).unwrap();
        assert_eq!(f, Function::from_static(&FUNCTION));
        assert_eq!(f.to_any(), again.property_at(0).1);
        let f = Function::from_static(&FUNCTION);
        assert_eq!(f.length(), 1);
        assert_eq!(f.text(), String::from_utf8("x => captured"));
        assert_eq!(
            f.call([].to_array()),
            Array::from_static(&CAPTURED).to_any()
        );
        assert_ne!(
            Object::from_static(&EMPTY),
            Object::from_static(&OTHER_EMPTY)
        );
    }

    #[test]
    fn static_self_has_descriptor_identity() {
        static SELF: StaticFunction = StaticFunction {
            code: |_, _| Function::from_static(&SELF).to_any(),
            length: 0,
            text: None,
        };
        static OTHER: StaticFunction = StaticFunction { ..SELF };
        let f = Function::from_static(&SELF);
        assert!(f.frame().is_empty());
        assert_eq!(f.call([].to_array()), f.clone().to_any());
        assert_ne!(f, Function::from_static(&OTHER));
        assert_ne!(
            f,
            Function::static_function(SELF.code, 0, [].to_array(), None)
        );
        crate::vm::test::assert_throws(|| f.text(), crate::vm::error::function_text());
    }

    #[test]
    fn static_functions_name_one_another_by_descriptor() {
        static FIRST: StaticFunction = StaticFunction {
            code: |_, _| Function::from_static(&SECOND).to_any(),
            length: 0,
            text: None,
        };
        static SECOND: StaticFunction = StaticFunction {
            code: |_, _| Function::from_static(&FIRST).to_any(),
            length: 0,
            text: None,
        };
        let first = Function::from_static(&FIRST);
        let second = Function::from_static(&SECOND);
        assert_ne!(first, second);
        assert_eq!(first.call([].to_array()), second.clone().to_any());
        assert_eq!(second.call([].to_array()), first.clone().to_any());
    }

    #[test]
    fn a_constant_object_is_read_as_any_object_is() {
        let key = String::from_utf8("f");
        let (name, value) = Object::from_static(&MODULE).property_at(0);
        assert_eq!(name, key);
        assert_eq!(
            Object::from_static(&MODULE)
                .own_property(&key)
                .map(crate::vm::ViewAny::to_any),
            Some(value.clone())
        );
        assert_eq!(
            Object::from_static(&MODULE).own_property(&String::from_utf8("missing")),
            None
        );
        static AB: [u8; 2] = *b"ab";
        static ASCII: StaticObject<1> = StaticObject::new([(&ascii(&AB), StaticAny::number(1.0))]);
        let ascii = Object::from_static(&ASCII);
        assert_eq!(ascii.property_at(0).0, String::from_utf8("ab"));
        assert_eq!(
            ascii
                .own_property(&String::from_utf8("ab"))
                .map(crate::vm::ViewAny::to_any),
            Some(1.0.to_any())
        );
        for missing in ["a", "abc", "ac"] {
            assert_eq!(ascii.own_property(&String::from_utf8(missing)), None);
        }
        let mut properties = Object::from_static(&MODULE).into_iter();
        assert_eq!(properties.len(), 1);
        assert_eq!(properties.next(), Some((name, value)));
        assert_eq!(properties.len(), 0);
        assert_eq!(properties.next(), None);
    }

    #[test]
    fn primitive_constants_use_runtime_value_semantics() {
        static BIG: StaticBigInt = {
            static WORDS: [u64; 1] = [42];
            unsafe { bigint(Sign::Negative, &WORDS) }
        };
        static WIDE: [u16; 2] = [0x61, 0xd800];
        static DELETE: [u8; 2] = *b"a\x7f";
        let fixtures: [(StaticAny, Any); 9] = [
            (StaticAny::bigint(&BIG), BigInt::from(-42_i64).to_any()),
            (
                StaticAny::string(const { &unsafe { utf16(&WIDE) } }),
                [0x61, 0xd800].to_string().to_any(),
            ),
            (
                StaticAny::string(const { &ascii(&DELETE) }),
                String::from_utf8("a\x7f").into(),
            ),
            (
                StaticAny::string(&crate::vm::known_strings::EMPTY),
                String::from_utf8("").into(),
            ),
            (StaticAny::number(-0.0), (-0.0).to_any()),
            (StaticAny::number(-f64::NAN), f64::NAN.to_any()),
            (StaticAny::boolean(false), false.to_any()),
            (StaticAny::nullish(Nullish::Undefined), Any::undefined()),
            (StaticAny::nullish(Nullish::Null), Nullish::Null.to_any()),
        ];
        for (constant, expected) in fixtures {
            assert!(constant.load().same_value(&expected));
        }
    }

    #[test]
    fn a_string_constant_answers_its_units() {
        static TEXT: StaticString = {
            static UNITS: [u8; 2] = *b"ab";
            ascii(&UNITS)
        };
        static WIDE: StaticString = {
            static UNITS: [u16; 2] = [0xd83d, 0xde00];
            unsafe { utf16(&UNITS) }
        };
        let (text, wide) = (String::from_static(&TEXT), String::from_static(&WIDE));
        assert_eq!((text.length(), text.item(1)), (2, 0x62));
        assert_eq!((wide.length(), wide.item(1)), (2, 0xde00));
    }

    /// Check the pointer shortcut as well as the observable result. A content
    /// comparison would give the same result for every pair of literals.
    fn check_equality<T: ContainerWrapper + PartialEq>(
        a: &T,
        b: &T,
        shortcut: Option<bool>,
        equal: bool,
    ) {
        for (a, b) in [(a, b), (b, a)] {
            assert_eq!(a.internal().literal_eq(b.internal()), shortcut);
            assert_eq!(a == b, equal);
        }
    }

    /// Two literals compare by identity; a value built at run time is no
    /// literal and compares by content, and neither is a string of one unit,
    /// which is the program's data without being a literal of it.
    #[test]
    fn literal_string_equality() {
        static AB: StaticString = {
            static UNITS: [u8; 2] = *b"ab";
            ascii(&UNITS)
        };
        static AC: StaticString = {
            static UNITS: [u8; 2] = *b"ac";
            ascii(&UNITS)
        };
        static A: StaticString = {
            static UNITS: [u8; 1] = *b"a";
            ascii(&UNITS)
        };
        static SURROGATE: StaticString = {
            static UNITS: [u16; 1] = [0xd800];
            unsafe { utf16(&UNITS) }
        };
        let load = String::from_static;
        let ab = load(&AB);
        check_equality(&ab, &load(&AB), Some(true), true);
        check_equality(&ab, &load(&AC), Some(false), false);
        check_equality(&ab, &[0x61, 0x62].to_string(), None, true);
        check_equality(&load(&AC), &[0x61, 0x62].to_string(), None, false);
        check_equality(&load(&SURROGATE), &[0xd800].to_string(), None, true);
        check_equality(&load(&A), &String::of_unit(0x61), None, true);
        check_equality(&load(&SURROGATE), &String::of_unit(0xd800), None, true);
        check_equality(&String::of_unit(0x61), &String::of_unit(0x62), None, false);
    }

    #[test]
    fn literal_bigint_equality() {
        static MAGNITUDE: [u64; 2] = [5, 1];
        static POS: StaticBigInt = unsafe { bigint(Sign::Positive, &MAGNITUDE) };
        static NEXT: StaticBigInt = {
            static WORDS: [u64; 2] = [6, 1];
            unsafe { bigint(Sign::Positive, &WORDS) }
        };
        static NEG: StaticBigInt = unsafe { bigint(Sign::Negative, &MAGNITUDE) };
        let load = BigInt::from_static;
        let pos = load(&POS);
        check_equality(&pos, &load(&POS), Some(true), true);
        check_equality(&pos, &load(&NEXT), Some(false), false);
        check_equality(&pos, &load(&NEG), Some(false), false);
        let built = |sign| BigInt::normalize_new(sign, MAGNITUDE.iter().copied());
        check_equality(&pos, &built(Sign::Positive), None, true);
        check_equality(&load(&NEG), &built(Sign::Positive), None, false);
        assert_eq!(StaticAny::bigint(&POS).load(), pos.to_any());
    }
}
