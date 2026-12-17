//! A value seen where it lives. Values are immutable and acyclic, so what a
//! container holds lives as long as the container does, and a read of it
//! needs no reference counted: [`ViewAny`] is that read. An owner keeps the
//! value; the view is the same sixteen bytes, `Copy`, with nothing to drop,
//! and becomes a value of its own only where one is kept
//! ([`ViewAny::to_any`]), which is where a reference is counted.
//!
//! A view is read by the rules a value is read by, because it is one: it
//! lends itself as the `&Any` every operation takes. Only a read that
//! answers another view is written here, by the same rules
//! (`indexed_key`, `property_name`, `storage::Object::find`).

use core::{marker::PhantomData, ops::Deref};

use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, Function, Index, StaticAny, String, Values, error,
        internal::value::{Internal, Type},
        member_access::{Indexed, indexed_key, is_length, property_name},
        storage::{self, object::Slot},
        throw,
    },
};

/// A value seen without owning it: the bytes of a value some owner keeps for
/// `'a`, or of one nothing has to keep.
#[derive(Clone, Copy)]
#[repr(transparent)]
pub struct ViewAny<'a>(Internal, PhantomData<&'a Any>);

const UNDEFINED: ViewAny<'static> =
    ViewAny::constant(StaticAny::Nullish(crate::vm::Nullish::Undefined));

fn number(n: u32) -> ViewAny<'static> {
    ViewAny::constant(StaticAny::Number(n as f64))
}

/// A view lends itself: an `Any` that is never dropped, so it counts nothing.
impl Deref for ViewAny<'_> {
    type Target = Any;
    fn deref(&self) -> &Any {
        // SAFETY: a view is the bytes of a value that lives for `'a`, and a
        // borrowed `Any` gives up no reference.
        unsafe { &*core::ptr::from_ref(self).cast::<Any>() }
    }
}

impl<'a> ViewAny<'a> {
    /// A constant seen: it has no owner and needs none.
    pub const fn constant(v: StaticAny) -> ViewAny<'static> {
        ViewAny(v.internal(), PhantomData)
    }

    /// As [`constant`](Self::constant), under the name compiled code writes.
    #[allow(non_snake_case)]
    pub const fn Static(v: StaticAny) -> ViewAny<'static> {
        Self::constant(v)
    }

    /// The values of a slice, seen where the slice holds them.
    pub(in crate::vm) fn slice(items: &'a [Any]) -> &'a [ViewAny<'a>] {
        // SAFETY: a view is transparent over the bytes a value is, and the
        // views live no longer than the values.
        unsafe { core::slice::from_raw_parts(items.as_ptr().cast(), items.len()) }
    }

    /// A value that needs no owner, seen: it is not counted.
    fn unowned(v: Any) -> ViewAny<'static> {
        let v = v.into_internal();
        assert!(!v.is_dyn());
        ViewAny(v, PhantomData)
    }

    /// The `count` items of `T` the value seen points at.
    ///
    /// # Safety
    ///
    /// The value points at `count` items of `T`.
    unsafe fn items<T>(self, count: usize) -> &'a [T] {
        // SAFETY: by the caller's contract; the owner keeps the data for `'a`.
        unsafe { self.0.items(count) }
    }

    /// The value as every operation that looks at an `&Any` takes it.
    pub const fn lend(self) -> Self {
        self
    }

    /// A value of its own: the one place a view counts a reference.
    pub fn to_any(self) -> Any {
        (*self).clone()
    }

    /// `self.key` and `self[key]` for a key the compiler resolved: what
    /// [`Any::dot_index`] ends with, seen where the receiver holds it.
    pub fn dot(self, key: Index) -> ViewAny<'a> {
        let length = self.0.len();
        match self.0.type_() {
            Type::Undefined | Type::Null => throw(error::nullish_to_object()),
            Type::Array => match indexed_key(length, key) {
                Indexed::Element(i) => {
                    // SAFETY: an array points at `length` values.
                    let items = unsafe { self.items::<ViewAny<'a>>(length as usize) };
                    items[i as usize]
                }
                Indexed::Length => number(length),
                Indexed::Absent => UNDEFINED,
            },
            Type::String => match indexed_key(length, key) {
                Indexed::Element(i) => {
                    let text = self.typed_ref::<String>().expect("a string");
                    Self::unowned(String::of_unit(text.item(i)).into())
                }
                Indexed::Length => number(length),
                Indexed::Absent => UNDEFINED,
            },
            Type::Object => {
                // SAFETY: an object points at `length` slots.
                let slots = unsafe { self.items::<Slot>(length as usize) };
                match storage::Object::find(slots, &property_name(key)) {
                    Some(v) => v.view(),
                    None => UNDEFINED,
                }
            }
            Type::Function => {
                if matches!(key, Index::String(s) if is_length(&String::from_static(s))) {
                    number(self.typed_ref::<Function>().expect("a function").length())
                } else {
                    UNDEFINED
                }
            }
            Type::Boolean | Type::Number | Type::BigInt => UNDEFINED,
        }
    }
}

impl Any {
    /// The value seen where it is.
    pub const fn view(&self) -> ViewAny<'_> {
        ViewAny(self.internal(), PhantomData)
    }

    /// Argument `index` seen where the call holds it, and `undefined` past
    /// the end of a short call.
    pub fn view_argument(args: Values<'_>, index: usize) -> ViewAny<'_> {
        if index < args.len() {
            args.view(index)
        } else {
            UNDEFINED
        }
    }
}

#[cfg(test)]
mod tests {
    use super::ViewAny;
    use crate::{
        sign::Sign,
        vm::{
            Any, Array, BigInt, Function, Index, Nullish, Object, StaticAny, StaticArray,
            StaticBigInt, StaticFunction, StaticObject, StaticString, String, ToAny, ToArray,
            ToObject, ToString, Values, ascii, bigint, error, known_strings, test::assert_throws,
            utf16,
        },
    };

    static ONE: StaticString = ascii("1");
    static LEADING_ZERO: StaticString = ascii("01");
    static NAME: StaticString = ascii("name");
    static MISSING: StaticString = ascii("missing");
    static TEXT: StaticString = ascii("ab");
    static WIDE: StaticString = unsafe { utf16(&[0xd83d, 0xde00]) };
    static BIG: StaticBigInt = unsafe { bigint(Sign::Positive, &[7]) };
    static INNER: StaticArray<2> =
        StaticArray::new([StaticAny::Number(1.0), StaticAny::String(&TEXT)]);
    static ITEMS: StaticArray<3> = StaticArray::new([
        StaticAny::Array(&INNER),
        StaticAny::Nullish(Nullish::Null),
        StaticAny::Boolean(true),
    ]);
    static FIELDS: StaticObject<3> = StaticObject::new([
        (&NAME, StaticAny::Array(&ITEMS)),
        (&known_strings::LENGTH, StaticAny::Number(5.0)),
        (&ONE, StaticAny::BigInt(&BIG)),
    ]);
    static CODE: StaticFunction = StaticFunction {
        code: |_, _| Any::undefined(),
        length: 3,
        text: None,
    };

    fn keys() -> impl Iterator<Item = Index> {
        let names = [
            &known_strings::LENGTH,
            &known_strings::ZERO,
            &ONE,
            &LEADING_ZERO,
            &NAME,
            &MISSING,
        ];
        let numbers = [-0.0, 0.5, 1.0, -1.0, 2.0, f64::NAN, f64::INFINITY];
        names
            .into_iter()
            .map(Index::String)
            .chain([0, 1, 2, 3, u32::MAX].into_iter().map(Index::Element))
            .chain(numbers.into_iter().map(|n| Index::Number(n.into())))
    }

    fn statics() -> [StaticAny; 9] {
        [
            StaticAny::Array(&ITEMS),
            StaticAny::Array(&INNER),
            StaticAny::Object(&FIELDS),
            StaticAny::String(&TEXT),
            StaticAny::String(&WIDE),
            StaticAny::Function(&CODE),
            StaticAny::BigInt(&BIG),
            StaticAny::Number(1.5),
            StaticAny::Boolean(false),
        ]
    }

    fn built() -> [Any; 8] {
        let inner = [1.0.to_any(), String::from_utf8("ab").into()].to_array();
        let items = [inner.to_any(), Nullish::Null.to_any(), true.to_any()].to_array();
        let fields = [
            (String::from_utf8("name"), items.clone().to_any()),
            (String::from_utf8("1"), false.to_any()),
            (String::from_utf8("length"), 5.0.to_any()),
            (String::from_utf8("1"), BigInt::from(7u64).to_any()),
        ]
        .to_object();
        let code = Function::static_function(|_, _| Any::undefined(), 3, [].to_array(), None);
        [
            items.to_any(),
            fields.to_any(),
            String::from_utf8("ab").into(),
            [0xd83d, 0xde00].to_string().to_any(),
            code.to_any(),
            BigInt::from(7u64).to_any(),
            1.5.to_any(),
            false.to_any(),
        ]
    }

    /// A view reads what the value reads, for every receiver and key, at
    /// two levels: what a container answers is read again.
    #[track_caller]
    fn agrees(view: ViewAny<'_>, value: &Any) {
        assert!(view.to_any().same_value(value));
        for key in keys() {
            let expected = value.dot_index(key).end();
            let found = view.dot(key);
            assert!(found.to_any().same_value(&expected));
            if !expected.is_nullish() {
                for key in keys() {
                    let expected = expected.dot_index(key).end();
                    assert!(found.dot(key).to_any().same_value(&expected));
                }
            }
        }
    }

    #[test]
    fn a_view_reads_what_the_value_reads() {
        for value in built() {
            agrees(value.view(), &value);
        }
        for item in statics() {
            let value = item.load();
            agrees(ViewAny::Static(item), &value);
            agrees(value.view(), &value);
        }
        // a code unit of a string is seen as the string of that unit
        let text: Any = String::from_utf8("ab").into();
        agrees(
            text.view().dot(Index::Element(0)),
            &String::from_utf8("a").into(),
        );
    }

    /// A view is the value's own sixteen bytes and counts nothing: only
    /// keeping it does.
    #[test]
    fn a_view_counts_no_reference() {
        let value = [1.0.to_any()].to_array().to_any();
        let references = || {
            // SAFETY: the value keeps its block.
            unsafe { crate::vm::internal::value::references(value.internal().ptr()) }
        };
        assert_eq!(references(), 1);
        let view = value.view();
        let lent = view.lend();
        assert!(lent.same_value(&value));
        assert_eq!(references(), 1);
        let kept = view.to_any();
        assert_eq!(references(), 2);
        drop(kept);
        assert_eq!(references(), 1);
        assert_eq!(size_of::<ViewAny<'_>>(), 16);
        assert_eq!(size_of::<Option<ViewAny<'_>>>(), 16);
        assert_eq!(size_of::<Any>(), 16);
        assert_eq!(size_of::<Option<Any>>(), 16);
    }

    #[test]
    fn a_nullish_receiver_throws() {
        let key = Index::Element(0);
        for value in [Any::undefined(), Nullish::Null.to_any()] {
            assert_throws(|| value.view().dot(key), error::nullish_to_object());
        }
        for item in [Nullish::Undefined, Nullish::Null].map(StaticAny::Nullish) {
            assert_throws(
                || ViewAny::Static(item).dot(key),
                error::nullish_to_object(),
            );
        }
        // a missing item is `undefined`, and reading it again throws
        let empty = Array::default().to_any();
        let missing = empty.view().dot(key);
        assert!(missing.to_any().is_undefined());
        assert_throws(|| missing.dot(key), error::nullish_to_object());
    }

    /// What a view answers is the value its owner holds, not a copy of it.
    #[test]
    fn an_item_keeps_its_identity() {
        let inner = [1.0.to_any()].to_array().to_any();
        let outer = [inner.clone()].to_array();
        let object = [(String::from_utf8("name"), outer.clone().to_any())]
            .to_object()
            .to_any();
        let found = object
            .view()
            .dot(Index::String(&NAME))
            .dot(Index::Element(0));
        assert!(found.internal().same(outer.lend(0).internal()));
        assert_eq!(found.to_any(), inner);
        let constant = Object::from_static(&FIELDS).to_any();
        let found = constant
            .view()
            .dot(Index::String(&NAME))
            .dot(Index::Element(0));
        assert_eq!(found.to_any(), Array::from_static(&INNER).to_any());
    }

    #[test]
    fn slots_are_seen_in_every_form() {
        let a = 1.0.to_any();
        let b = String::from_utf8("b").to_any();
        let items = [a.clone(), b.clone()];
        let array = items.clone().to_array();
        let constant = Array::from_static(&INNER);
        let refs = [a.view(), b.view()];
        let forms = [
            Values::from(&items),
            Values::new(&refs),
            Values::from(&array),
        ];
        for values in forms {
            assert_eq!(values.view(0).to_any(), a);
            assert_eq!(values.view(1).to_any(), b);
            assert_eq!(Any::view_argument(values, 1).to_any(), b);
            assert!(Any::view_argument(values, 2).to_any().is_undefined());
        }
        let values = Values::from(&constant);
        assert_eq!(values.view(0).to_any(), 1.0.to_any());
        assert_eq!(values.view(1).to_any(), String::from_static(&TEXT).to_any());
    }
}
