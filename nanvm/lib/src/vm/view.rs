//! A value seen where it lives. Values are immutable and acyclic, so what a
//! container holds lives as long as the container does, and a read of it
//! needs no reference counted: [`View`] is that read. An owner keeps the
//! value; the view is the same sixteen bytes, `Copy`, with nothing to drop,
//! and becomes a value of its own only where one is kept ([`View::keep`]),
//! which is where a reference is counted.
//!
//! An operation that only reads an operand takes it as a view, by value:
//! `to_boolean`, `strict_eq`, a member step, a call. A caller that owns the
//! value writes [`Any::view`]; one that already sees it passes what it has.
//! A view is still the value, so it also lends itself as the `&Any` or the
//! `&String` a method of the value takes, and is seen as one type by
//! [`ViewAny::try_string`] and the like. The read that answers another view,
//! [`ViewAny::dot`], is written here by the rules every read follows
//! (`indexed_key`, `property_name`, `storage::Object::find`).

use core::{marker::PhantomData, ops::Deref};

use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, Array, BigInt, Function, Index, Object, StaticAny, String, Values,
        any::{Shaped, Typed},
        error,
        internal::value::{Internal, Type},
        member_access::{Indexed, indexed_key, is_length, property_name},
        storage::{self, object::Slot},
        throw,
    },
};

/// A value seen without owning it: the bytes of a value some owner keeps for
/// `'a`, or of one nothing has to keep. `T` is what the value is known to
/// be: `Any`, or a value of one type under that type's name.
#[repr(transparent)]
pub struct View<'a, T = Any>(Internal, PhantomData<&'a T>);

/// A value of any type, seen.
pub type ViewAny<'a> = View<'a, Any>;
/// A string, seen.
pub type ViewString<'a> = View<'a, String>;
/// A bigint, seen.
pub type ViewBigInt<'a> = View<'a, BigInt>;
/// An object, seen.
pub type ViewObject<'a> = View<'a, Object>;
/// An array, seen.
pub type ViewArray<'a> = View<'a, Array>;
/// A function, seen.
pub type ViewFunction<'a> = View<'a, Function>;

impl<T> Clone for View<'_, T> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<T> Copy for View<'_, T> {}

pub(crate) const UNDEFINED: ViewAny<'static> =
    ViewAny::constant(StaticAny::nullish(crate::vm::Nullish::Undefined));

fn number(n: u32) -> ViewAny<'static> {
    ViewAny::constant(StaticAny::number(n as f64))
}

/// A view lends itself: a value that is never dropped, so it counts nothing.
impl<T: Shaped> Deref for View<'_, T> {
    type Target = T;
    fn deref(&self) -> &T {
        // SAFETY: a view is the bytes of a value of `T` that lives for `'a`,
        // and a borrowed value gives up no reference.
        unsafe { &*core::ptr::from_ref(self).cast::<T>() }
    }
}

impl<'a, T: Shaped> View<'a, T> {
    /// The view without the name of its type: a copy.
    pub const fn any(self) -> ViewAny<'a> {
        View(self.0, PhantomData)
    }

    /// A value of its own: the one place a view counts a reference.
    pub fn keep(self) -> T
    where
        T: Clone,
    {
        (*self).clone()
    }
}

impl core::fmt::Debug for ViewAny<'_> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        (**self).fmt(f)
    }
}

impl PartialEq for ViewAny<'_> {
    fn eq(&self, other: &Self) -> bool {
        self.strict_eq(*other)
    }
}

impl<'a> ViewAny<'a> {
    /// A missing argument or property needs no owner.
    pub const fn undefined() -> Self {
        UNDEFINED
    }

    /// A constant seen: it has no owner and needs none.
    pub const fn constant(v: StaticAny) -> ViewAny<'static> {
        View(v.internal(), PhantomData)
    }

    /// The value seen under the name of `T`, if it is of that type: a copy.
    pub(in crate::vm) fn typed<T: Typed>(self) -> Option<View<'a, T>> {
        (self.0.type_() == T::TYPE).then_some(View(self.0, PhantomData))
    }

    /// The string seen, if the value is one.
    pub fn try_string(self) -> Option<ViewString<'a>> {
        self.typed()
    }

    /// The bigint seen, if the value is one.
    pub fn try_bigint(self) -> Option<ViewBigInt<'a>> {
        self.typed()
    }

    /// The object seen, if the value is one.
    pub fn try_object(self) -> Option<ViewObject<'a>> {
        self.typed()
    }

    /// The array seen, if the value is one.
    pub fn try_array(self) -> Option<ViewArray<'a>> {
        self.typed()
    }

    /// The function seen, if the value is one.
    pub fn try_function(self) -> Option<ViewFunction<'a>> {
        self.typed()
    }

    /// The values of a slice, seen where the slice holds them.
    pub(in crate::vm) fn slice(items: &'a [Any]) -> &'a [ViewAny<'a>] {
        // SAFETY: a view is transparent over the bytes a value is, and the
        // views live no longer than the values.
        unsafe { core::slice::from_raw_parts(items.as_ptr().cast(), items.len()) }
    }

    /// A value that needs no owner, seen: it is not counted.
    pub(in crate::vm) fn unowned(v: Any) -> ViewAny<'static> {
        let v = v.into_internal();
        assert!(!v.is_dyn());
        View(v, PhantomData)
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

    /// The same view, for a lifetime the caller answers for.
    ///
    /// # Safety
    ///
    /// Whatever keeps the value keeps it for as long as the result is used.
    pub(in crate::vm) const unsafe fn unbound<'b>(self) -> ViewAny<'b> {
        View(self.0, PhantomData)
    }

    /// As [`keep`](Self::keep), under the name compiled code writes.
    pub fn to_any(self) -> Any {
        self.keep()
    }

    /// `self.key` and `self[key]` for a key the compiler resolved: what
    /// [`Any::dot_index`] ends with, seen where the receiver holds it.
    pub fn dot(self, key: Index) -> ViewAny<'a> {
        let length = self.0.len();
        match self.0.type_() {
            Type::Undefined | Type::Null => throw(error::nullish_to_object()),
            Type::Array => match indexed_key(length, key) {
                Indexed::Element(i) => self.try_array().expect("an array").item(i),
                Indexed::Length => number(length),
                Indexed::Absent => UNDEFINED,
            },
            Type::String => match indexed_key(length, key) {
                Indexed::Element(i) => {
                    let text = self.try_string().expect("a string");
                    Self::unowned(String::of_unit(text.item(i)).into())
                }
                Indexed::Length => number(length),
                Indexed::Absent => UNDEFINED,
            },
            Type::Object => self
                .try_object()
                .expect("an object")
                .own_property(&property_name(key))
                .unwrap_or(UNDEFINED),
            Type::Function => {
                if matches!(key, Index::String(s) if is_length(&String::from_static(s))) {
                    number(self.try_function().expect("a function").length())
                } else {
                    UNDEFINED
                }
            }
            Type::Boolean | Type::Number | Type::BigInt => UNDEFINED,
        }
    }
}

impl<'a> View<'a, Array> {
    /// Lend an element for the lifetime of the array's owner.
    /// Panics if the index is out of bounds.
    #[inline]
    pub fn item(self, index: u32) -> ViewAny<'a> {
        // SAFETY: an array points at len values held by its owner for 'a.
        let items = unsafe { self.any().items::<ViewAny<'a>>(self.0.len() as usize) };
        items[index as usize]
    }
}

impl<'a> View<'a, Object> {
    /// Look up a property for as long as the owner keeps the object.
    pub fn own_property(self, key: &String) -> Option<ViewAny<'a>> {
        // SAFETY: the object points at `len` slots held by its owner for 'a.
        let slots = unsafe { self.any().items::<Slot>(self.0.len() as usize) };
        storage::Object::find(slots, key)
    }
}

impl Function {
    /// The function seen where it is.
    pub const fn view(&self) -> ViewFunction<'_> {
        // SAFETY: a function is transparent over an `Any`.
        let value = unsafe { &*core::ptr::from_ref(self).cast::<Any>() };
        View(value.internal(), PhantomData)
    }
}

impl Any {
    /// The value seen where it is.
    pub const fn view(&self) -> ViewAny<'_> {
        View(self.internal(), PhantomData)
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
    use super::{ViewAny, ViewArray, ViewString};
    use crate::{
        common::sized_index::SizedIndex,
        sign::Sign,
        vm::{
            Any, Array, BigInt, Function, Index, Nullish, Object, StaticAny, StaticArray,
            StaticBigInt, StaticFunction, StaticObject, StaticString, String, ToAny, ToArray,
            ToObject, ToString, Values, ascii, bigint, error, known_strings, test::assert_throws,
            utf16,
        },
    };

    static ONE: StaticString = {
        static UNITS: [u8; 1] = *b"1";
        ascii(&UNITS)
    };
    static LEADING_ZERO: StaticString = {
        static UNITS: [u8; 2] = *b"01";
        ascii(&UNITS)
    };
    static NAME: StaticString = {
        static UNITS: [u8; 4] = *b"name";
        ascii(&UNITS)
    };
    static MISSING: StaticString = {
        static UNITS: [u8; 7] = *b"missing";
        ascii(&UNITS)
    };
    static TEXT: StaticString = {
        static UNITS: [u8; 2] = *b"ab";
        ascii(&UNITS)
    };
    static WIDE: StaticString = {
        static UNITS: [u16; 2] = [0xd83d, 0xde00];
        unsafe { utf16(&UNITS) }
    };
    static BIG: StaticBigInt = {
        static WORDS: [u64; 1] = [7];
        unsafe { bigint(Sign::Positive, &WORDS) }
    };
    static INNER: StaticArray<2> =
        StaticArray::new([StaticAny::number(1.0), StaticAny::string(&TEXT)]);
    static ITEMS: StaticArray<3> = StaticArray::new([
        StaticAny::array(&INNER),
        StaticAny::nullish(Nullish::Null),
        StaticAny::boolean(true),
    ]);
    static FIELDS: StaticObject<3> = StaticObject::new([
        (&NAME, StaticAny::array(&ITEMS)),
        (&known_strings::LENGTH, StaticAny::number(5.0)),
        (&ONE, StaticAny::bigint(&BIG)),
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
            StaticAny::array(&ITEMS),
            StaticAny::array(&INNER),
            StaticAny::object(&FIELDS),
            StaticAny::string(&TEXT),
            StaticAny::string(&WIDE),
            StaticAny::function(&CODE),
            StaticAny::bigint(&BIG),
            StaticAny::number(1.5),
            StaticAny::boolean(false),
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
            let expected = value.view().dot_index(key).end();
            let found = view.dot(key);
            assert!(found.to_any().same_value(&expected));
            if !expected.is_nullish() {
                for key in keys() {
                    let expected = expected.view().dot_index(key).end();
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
            agrees(ViewAny::constant(item), &value);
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
        let lent = view;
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

    /// A view of one type is the value under that type's name, and each
    /// conversion answers only for its own type.
    #[test]
    fn a_view_of_one_type() {
        let text: Any = String::from_utf8("ab").into();
        let list = [1.0.to_any(), text.clone()].to_array().to_any();
        let object = [(String::from_utf8("k"), list.clone())]
            .to_object()
            .to_any();
        let function =
            Function::static_function(|_, _| Any::undefined(), 2, [].to_array(), None).to_any();
        let big = BigInt::from_static(&BIG).to_any();

        let string = text.view().try_string().unwrap();
        assert_eq!(string.length(), 2);
        assert_eq!(string.item(1), 0x62);
        let array = list.view().try_array().unwrap();
        assert_eq!(array.as_slice().len(), 2);
        let item = list.view().try_array().unwrap().item(1);
        assert_eq!(item, text.view());
        assert!(
            object
                .view()
                .try_object()
                .unwrap()
                .has_own_property(&String::from_utf8("k"))
        );
        assert_eq!(function.view().try_function().unwrap().length(), 2);
        assert_eq!(*big.view().try_bigint().unwrap(), BigInt::from_static(&BIG));

        // The item of an array, seen and then seen as the string it is.
        let item = list.view().dot(Index::Element(1)).try_string().unwrap();
        assert_eq!(item.any().to_any(), text);

        for value in [&text, &list, &object, &function, &big, &1.0.to_any()] {
            let view = value.view();
            let known = [
                view.try_string().is_some(),
                view.try_bigint().is_some(),
                view.try_object().is_some(),
                view.try_array().is_some(),
                view.try_function().is_some(),
            ];
            let expected = [&text, &big, &object, &list, &function].map(|v| v == value);
            assert_eq!(known, expected);
        }

        // Keeping a view of one type counts one reference.
        // SAFETY: the test keeps the array.
        let references =
            || unsafe { crate::vm::internal::value::references(list.internal().ptr()) };
        let before = references();
        let kept: Array = array.keep();
        assert_eq!(references(), before + 1);
        assert_eq!(kept.to_any(), list);
        assert_eq!(size_of::<ViewString<'_>>(), 16);
        assert_eq!(size_of::<Option<ViewArray<'_>>>(), 16);
    }

    #[test]
    fn a_nullish_receiver_throws() {
        let key = Index::Element(0);
        for value in [Any::undefined(), Nullish::Null.to_any()] {
            assert_throws(|| value.view().dot(key), error::nullish_to_object());
        }
        for item in [Nullish::Undefined, Nullish::Null].map(StaticAny::nullish) {
            assert_throws(
                || ViewAny::constant(item).dot(key),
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
        assert!(found.internal().same(outer.item(0).internal()));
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
