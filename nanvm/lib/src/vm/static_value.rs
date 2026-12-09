use crate::{
    common::sized_index::SizedIndex,
    sign::Sign,
    vm::{Any, Array, BigInt, Function, Nullish, Object, StaticCode, String, ToAny},
};

/// A string constant, in the form its descriptor was written in. A VM reads
/// either through [`SizedIndex`] and need not widen the ASCII form.
///
/// Two literals a VM loaded from descriptors are equal exactly when they are
/// one descriptor: their content is not compared. That is why a descriptor
/// is made only by [`ascii`] and [`utf16`], which are `unsafe`.
pub struct StaticString(Units);

enum Units {
    Utf16(&'static [u16]),
    /// One code unit per byte, every byte below `0x80`.
    Ascii(&'static [u8]),
}

/// A string descriptor of UTF-16 code units.
///
/// # Safety
///
/// The executable holds no other descriptor of the same string that a value
/// of this one can meet: two descriptors of one string compare as different
/// strings. Compiled programs reuse descriptors from [`super::known_strings`]
/// and declare each remaining literal once.
pub const unsafe fn utf16(units: &'static [u16]) -> StaticString {
    StaticString(Units::Utf16(units))
}

/// A string descriptor of ASCII text. Refuses a non-ASCII character, when
/// the `static` it initializes is compiled.
///
/// # Safety
///
/// As [`utf16`]: no other descriptor of the same string that a value of
/// this one can meet.
pub const unsafe fn ascii(text: &'static str) -> StaticString {
    assert!(text.is_ascii());
    StaticString(Units::Ascii(text.as_bytes()))
}

impl SizedIndex<usize> for StaticString {
    type Output = u16;
    fn length(&self) -> usize {
        match self.0 {
            Units::Utf16(units) => units.len(),
            Units::Ascii(bytes) => bytes.len(),
        }
    }
    fn item(&self, i: usize) -> u16 {
        match self.0 {
            Units::Utf16(units) => units[i],
            Units::Ascii(bytes) => bytes[i].into(),
        }
    }
}

/// Canonical little-endian magnitude with no high zero word. Zero has no
/// words and a positive sign. Made only by [`bigint`], for the reason a
/// [`StaticString`] is made only by its two functions.
pub struct StaticBigInt {
    pub(super) sign: Sign,
    words: &'static [u64],
}

impl StaticBigInt {
    pub const fn sign(&self) -> Sign {
        self.sign
    }
    pub const fn words(&self) -> &'static [u64] {
        self.words
    }
}

/// A bigint descriptor of a sign and a canonical magnitude.
///
/// # Safety
///
/// As [`utf16`]: the executable holds no other descriptor of the same
/// bigint that a value of this one can meet.
pub const unsafe fn bigint(sign: Sign, words: &'static [u64]) -> StaticBigInt {
    StaticBigInt { sign, words }
}

pub struct StaticArray(pub &'static [StaticAny]);
/// Own properties in VM enumeration order, with unique keys.
pub struct StaticObject(pub &'static [(&'static StaticString, StaticAny)]);
/// A module function whose code refers directly to its captured constants.
pub struct StaticFunction {
    pub code: StaticCode,
    pub length: u32,
    pub text: Option<&'static StaticString>,
}

/// A module constant. Identity-bearing values refer to named static descriptors.
pub enum StaticAny {
    Nullish(Nullish),
    Boolean(bool),
    Number(f64),
    String(&'static StaticString),
    BigInt(&'static StaticBigInt),
    Array(&'static StaticArray),
    Object(&'static StaticObject),
    Function(&'static StaticFunction),
}

#[cfg(test)]
std::thread_local! {
    static DESCRIPTOR_LOADS: core::cell::Cell<usize> = const { core::cell::Cell::new(0) };
}

#[cfg(test)]
pub(crate) fn descriptor_loads() -> usize {
    DESCRIPTOR_LOADS.get()
}

impl StaticAny {
    pub fn load(&self) -> Any {
        #[cfg(test)]
        DESCRIPTOR_LOADS.set(descriptor_loads() + 1);
        match self {
            Self::Nullish(v) => (*v).to_any(),
            Self::Boolean(v) => (*v).to_any(),
            Self::Number(v) => (*v).to_any(),
            Self::String(v) => String::from_static(v).to_any(),
            Self::BigInt(v) => BigInt::from_static(v).to_any(),
            Self::Array(v) => Array::from_static(v).to_any(),
            Self::Object(v) => Object::from_static(v).to_any(),
            Self::Function(v) => Function::from_static(v).to_any(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vm::{ContainerWrapper, IContainer, ToArray, ToString};

    #[test]
    fn static_array_reads_only_the_selected_descriptor() {
        static ITEMS: StaticArray = StaticArray(&[
            StaticAny::Number(10.0),
            StaticAny::Number(20.0),
            StaticAny::Number(30.0),
        ]);

        static OTHER: StaticArray = StaticArray(ITEMS.0);

        let before = descriptor_loads();
        let array = Array::from_static(&ITEMS);
        let another = array.clone();
        assert_eq!(array, another);
        assert_eq!(array, Array::from_static(&ITEMS));
        assert_ne!(array, Array::from_static(&OTHER));
        assert_eq!(array.length(), 3);
        assert!(array.get(3).is_none());
        assert_eq!(descriptor_loads(), before);

        assert_eq!(array.item(1), Any::from(20.0));
        assert_eq!(descriptor_loads(), before + 1);
        another.with_item(2, |value| assert_eq!(value, &Any::from(30.0)));
        assert_eq!(descriptor_loads(), before + 2);

        let mut slots = array.clone().into_iter();
        assert_eq!(slots.nth(1), Some(Any::from(20.0)));
        assert_eq!(slots.count(), 1);
        assert_eq!(descriptor_loads(), before + 3);
        assert_eq!(array.into_iter().last(), Some(Any::from(30.0)));
        assert_eq!(descriptor_loads(), before + 4);
    }

    static CAPTURED: StaticArray = StaticArray(&[StaticAny::Number(42.0)]);
    static FUNCTION: StaticFunction = StaticFunction {
        code: |_, _| Ok(Array::from_static(&CAPTURED).to_any()),
        length: 1,
        text: Some(&unsafe { ascii("x => captured") }),
    };
    static MODULE: StaticObject =
        StaticObject(&[(&unsafe { utf16(&[0x66]) }, StaticAny::Function(&FUNCTION))]);
    static EMPTY: StaticObject = StaticObject(&[]);
    static OTHER_EMPTY: StaticObject = StaticObject(&[]);

    #[test]
    fn load_module_and_call_captured_function() {
        let module = Object::from_static(&MODULE);
        let again = Object::from_static(&MODULE);
        assert_eq!(module, again);
        assert_eq!(module.property_at(0).0, crate::vm::String::from_utf8("f"));
        let f = Function::try_from(module.property_at(0).1).unwrap();
        assert_eq!(f, Function::from_static(&FUNCTION));
        assert_eq!(f.to_any(), again.property_at(0).1);
        let f = Function::from_static(&FUNCTION);
        assert_eq!(f.length(), 1);
        assert_eq!(f.text(), Ok(crate::vm::String::from_utf8("x => captured")));
        assert_eq!(
            f.call([].to_array()),
            Ok(Array::from_static(&CAPTURED).to_any())
        );
        assert_ne!(
            Object::from_static(&EMPTY),
            Object::from_static(&OTHER_EMPTY)
        );
        assert_eq!(
            Object::from_static(&EMPTY).address(),
            core::ptr::addr_of!(EMPTY) as usize
        );
    }

    #[test]
    fn static_self_has_descriptor_identity() {
        static SELF: StaticFunction = StaticFunction {
            code: |_, _| Ok(Function::from_static(&SELF).to_any()),
            length: 0,
            text: None,
        };
        static OTHER: StaticFunction = StaticFunction { ..SELF };
        let f = Function::from_static(&SELF);
        assert!(f.frame().is_empty());
        assert_eq!(f.call([].to_array()), Ok(f.clone().to_any()));
        assert_ne!(f, Function::from_static(&OTHER));
        assert_ne!(
            f,
            Function::static_function(SELF.code, 0, [].to_array(), None)
        );
        assert!(f.text().is_err());
    }

    #[test]
    fn static_functions_name_one_another_by_descriptor() {
        static FIRST: StaticFunction = StaticFunction {
            code: |_, _| Ok(Function::from_static(&SECOND).to_any()),
            length: 0,
            text: None,
        };
        static SECOND: StaticFunction = StaticFunction {
            code: |_, _| Ok(Function::from_static(&FIRST).to_any()),
            length: 0,
            text: None,
        };
        let first = Function::from_static(&FIRST);
        let second = Function::from_static(&SECOND);
        assert_ne!(first, second);
        assert_eq!(first.call([].to_array()), Ok(second.clone().to_any()));
        assert_eq!(second.call([].to_array()), Ok(first.clone().to_any()));
    }

    #[test]
    fn static_object_reads_return_owned_values_with_descriptor_identity() {
        let key = String::from_utf8("f");
        let (name, value) = Object::from_static(&MODULE).property_at(0);
        assert_eq!(name, key);
        assert_eq!(
            Object::from_static(&MODULE).own_property(&key),
            Some(value.clone())
        );
        assert_eq!(
            Object::from_static(&MODULE).own_property(&crate::vm::String::from_utf8("missing")),
            None
        );
        static ASCII: StaticObject =
            StaticObject(&[(&unsafe { ascii("ab") }, StaticAny::Number(1.0))]);
        let ascii = Object::from_static(&ASCII);
        assert_eq!(ascii.property_at(0).0, crate::vm::String::from_utf8("ab"));
        assert_eq!(
            ascii.own_property(&crate::vm::String::from_utf8("ab")),
            Some(1.0.to_any())
        );
        for missing in ["a", "abc", "ac"] {
            assert_eq!(
                ascii.own_property(&crate::vm::String::from_utf8(missing)),
                None
            );
        }
        let mut properties = Object::from_static(&MODULE).into_iter();
        assert_eq!(properties.len(), 1);
        assert_eq!(properties.next(), Some((name, value)));
        assert_eq!(properties.len(), 0);
        assert_eq!(properties.next(), None);
    }

    #[test]
    fn primitive_constants_use_runtime_value_semantics() {
        static BIG: StaticBigInt = unsafe { bigint(Sign::Negative, &[42]) };
        let fixtures: [(StaticAny, Any); 7] = [
            (StaticAny::BigInt(&BIG), BigInt::from(-42_i64).to_any()),
            (
                StaticAny::String(const { &unsafe { utf16(&[0x61, 0xd800]) } }),
                [0x61, 0xd800].to_string().to_any(),
            ),
            (
                StaticAny::String(const { &unsafe { ascii("a\x7f") } }),
                crate::vm::String::from_utf8("a\x7f").into(),
            ),
            (
                StaticAny::String(&crate::vm::known_strings::EMPTY),
                crate::vm::String::from_utf8("").into(),
            ),
            (StaticAny::Number(-0.0), (-0.0).to_any()),
            (StaticAny::Boolean(false), false.to_any()),
            (StaticAny::Nullish(Nullish::Undefined), Any::undefined()),
        ];
        for (descriptor, expected) in fixtures {
            assert!(descriptor.load().same_value(&expected));
        }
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

    /// Two literals compare by descriptor; a value built at run time is no
    /// literal and compares by content.
    #[test]
    fn literal_string_equality() {
        static AB: StaticString = unsafe { ascii("ab") };
        static AC: StaticString = unsafe { ascii("ac") };
        static SURROGATE: StaticString = unsafe { utf16(&[0xd800]) };
        let load = String::from_static;
        let ab = load(&AB);
        check_equality(&ab, &load(&AB), Some(true), true);
        check_equality(&ab, &load(&AC), Some(false), false);
        check_equality(&ab, &[0x61, 0x62].to_string(), None, true);
        check_equality(&load(&AC), &[0x61, 0x62].to_string(), None, false);
        check_equality(&load(&SURROGATE), &[0xd800].to_string(), None, true);
    }

    #[test]
    fn literal_bigint_equality() {
        const MAGNITUDE: &[u64] = &[5, 1];
        static POS: StaticBigInt = StaticBigInt {
            sign: Sign::Positive,
            words: MAGNITUDE,
        };
        static NEXT: StaticBigInt = unsafe { bigint(Sign::Positive, &[6, 1]) };
        static NEG: StaticBigInt = StaticBigInt {
            sign: Sign::Negative,
            words: MAGNITUDE,
        };
        let load = BigInt::from_static;
        let pos = load(&POS);
        check_equality(&pos, &load(&POS), Some(true), true);
        check_equality(&pos, &load(&NEXT), Some(false), false);
        check_equality(&pos, &load(&NEG), Some(false), false);
        let built = |sign| BigInt::normalize_new(sign, MAGNITUDE.iter().copied());
        check_equality(&pos, &built(Sign::Positive), None, true);
        check_equality(&load(&NEG), &built(Sign::Positive), None, false);
        assert_eq!(StaticAny::BigInt(&POS).load(), pos.to_any());
    }
}
