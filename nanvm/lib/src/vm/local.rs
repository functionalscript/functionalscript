//! A value seen where it lives. Values are immutable and acyclic, so what a
//! container holds lives as long as the container does, and a read of it
//! needs no reference counted: [`LocalAny`] is that read. An owner keeps the
//! value; the view is `Copy`, has nothing to drop, and becomes a value of its
//! own only where one is kept ([`LocalAny::to_any`]).

use std::borrow::Cow;

use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, ContainerWrapper, Index, StaticAny, StaticArray, StaticObject, String, ToAny, Values,
        error,
        member_access::{canonical_index, is_length, string_to_index},
        storage,
        string_coercion::number_to_string,
        throw,
    },
};

/// A value seen without owning it.
#[derive(Clone, Copy)]
pub enum LocalAny<'a> {
    /// A value an owner keeps for `'a`: an argument, a capture, a local, or
    /// an item of a container built while the program runs.
    Ref(&'a Any),
    /// A value that has no owner: a scalar, or an item of a constant.
    Static(StaticAny),
    /// One code unit of a string, which reads as the string of that unit.
    Unit(u16),
}

const UNDEFINED: LocalAny<'static> =
    LocalAny::Static(StaticAny::Nullish(crate::vm::Nullish::Undefined));

fn number(n: u32) -> LocalAny<'static> {
    LocalAny::Static(StaticAny::Number(n.into()))
}

/// What an indexed receiver of `length` items answers `key` with: an item in
/// bounds, as `item` reads it, the length for the name `length`, and
/// `undefined` for every other key.
fn indexed<'a>(length: u32, key: Index, item: impl FnOnce(u32) -> LocalAny<'a>) -> LocalAny<'a> {
    let index = match key {
        Index::Element(i) => Some(i),
        Index::Number(n) => canonical_index(n),
        Index::String(s) => {
            let name = String::from_static(s);
            if is_length(&name) {
                return number(length);
            }
            string_to_index(&name)
        }
    };
    match index {
        Some(i) if i < length => item(i),
        _ => UNDEFINED,
    }
}

fn units<'a, T: SizedIndex<usize, Output = u16> + ?Sized>(text: &T, key: Index) -> LocalAny<'a> {
    indexed(text.length() as u32, key, |i| {
        LocalAny::Unit(text.item(i as usize))
    })
}

fn static_array(array: &'static StaticArray, key: Index) -> LocalAny<'static> {
    indexed(array.0.len() as u32, key, |i| {
        LocalAny::Static(array.0[i as usize])
    })
}

fn name(key: Index) -> String {
    match key {
        Index::String(s) => String::from_static(s),
        Index::Number(n) => number_to_string(n),
        Index::Element(i) => number_to_string(i.into()),
    }
}

fn static_object(object: &'static StaticObject, key: Index) -> LocalAny<'static> {
    let name = name(key);
    match object
        .0
        .iter()
        .find(|(k, _)| String::from_static(k) == name)
    {
        Some((_, v)) => LocalAny::Static(*v),
        None => UNDEFINED,
    }
}

/// A function answers its `length` and no other name.
fn function(length: u32, key: Index) -> LocalAny<'static> {
    if matches!(key, Index::String(s) if is_length(&String::from_static(s))) {
        number(length)
    } else {
        UNDEFINED
    }
}

fn array<'a>(array: &'a storage::Array, key: Index) -> LocalAny<'a> {
    match array {
        storage::Array::Owned(items) => indexed(items.len() as u32, key, |i| {
            LocalAny::Ref(&items[i as usize])
        }),
        storage::Array::Static(descriptor) => static_array(descriptor, key),
    }
}

fn object<'a>(object: &'a storage::Object, key: Index) -> LocalAny<'a> {
    match object {
        storage::Object::Owned(items) => {
            let name = name(key);
            match items.iter().rev().find(|(k, _)| *k == name) {
                Some((_, v)) => LocalAny::Ref(v),
                None => UNDEFINED,
            }
        }
        storage::Object::Static(descriptor) => static_object(descriptor, key),
    }
}

impl<'a> LocalAny<'a> {
    /// The value as every operation that looks at an `&Any` takes it. Only a
    /// constant's item and a code unit are made here, and neither counts a
    /// reference.
    pub fn lend(self) -> Cow<'a, Any> {
        match self {
            Self::Ref(v) => Cow::Borrowed(v),
            Self::Static(v) => Cow::Owned(v.load()),
            Self::Unit(u) => Cow::Owned(String::of_unit(u).to_any()),
        }
    }

    /// A value of its own: the one place a view counts a reference.
    pub fn to_any(self) -> Any {
        self.lend().into_owned()
    }

    /// `self.key` and `self[key]` for a key the compiler resolved: what
    /// [`Any::dot_index`] ends with, seen where the receiver holds it.
    pub fn dot(self, key: Index) -> LocalAny<'a> {
        match self {
            Self::Ref(v) => match v {
                Any::Nullish(_) => throw(error::nullish_to_object()),
                Any::Array(v) => array(v.storage(), key),
                Any::String(v) => units(v.internal(), key),
                Any::Object(v) => object(v.storage(), key),
                Any::Function(v) => function(v.length(), key),
                Any::Boolean(_) | Any::Number(_) | Any::BigInt(_) => UNDEFINED,
            },
            Self::Static(v) => match v {
                StaticAny::Nullish(_) => throw(error::nullish_to_object()),
                StaticAny::Array(v) => static_array(v, key),
                StaticAny::String(v) => units(v, key),
                StaticAny::Object(v) => static_object(v, key),
                StaticAny::Function(v) => function(v.length, key),
                StaticAny::Boolean(_) | StaticAny::Number(_) | StaticAny::BigInt(_) => UNDEFINED,
            },
            Self::Unit(u) => indexed(1, key, |_| Self::Unit(u)),
        }
    }
}

impl Any {
    /// The value seen where it is.
    pub fn local(&self) -> LocalAny<'_> {
        LocalAny::Ref(self)
    }

    /// Argument `index` seen where the call holds it, and `undefined` past
    /// the end of a short call.
    pub fn local_argument(args: Values<'_>, index: usize) -> LocalAny<'_> {
        if index < args.len() {
            args.local(index)
        } else {
            UNDEFINED
        }
    }
}

impl<'a> Values<'a> {
    /// The selected slot seen where it is. Panics if the index is out of bounds.
    pub fn local(self, index: usize) -> LocalAny<'a> {
        match self {
            Self::Slice(items) => LocalAny::Ref(&items[index]),
            Self::Refs(items) => LocalAny::Ref(items[index]),
            Self::Receiver(receiver, _) if index == 0 => LocalAny::Ref(receiver),
            Self::Receiver(_, items) => LocalAny::Ref(&items[index - 1]),
            Self::Array(items) => match items.storage() {
                storage::Array::Owned(items) => LocalAny::Ref(&items[index]),
                storage::Array::Static(descriptor) => LocalAny::Static(descriptor.0[index]),
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::LocalAny;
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
    static INNER: StaticArray = StaticArray(&[StaticAny::Number(1.0), StaticAny::String(&TEXT)]);
    static ITEMS: StaticArray = StaticArray(&[
        StaticAny::Array(&INNER),
        StaticAny::Nullish(Nullish::Null),
        StaticAny::Boolean(true),
    ]);
    static FIELDS: StaticObject = StaticObject(&[
        (&NAME, StaticAny::Array(&ITEMS)),
        (&known_strings::LENGTH, StaticAny::Number(5.0)),
        (&ONE, StaticAny::BigInt(&BIG)),
    ]);
    static CODE: StaticFunction = StaticFunction {
        code: |_, _| Any::undefined(),
        length: 3,
        text: None,
    };

    fn keys() -> Vec<Index> {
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
            .collect()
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

    fn built() -> Vec<Any> {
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
        vec![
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
    fn agrees(view: LocalAny<'_>, value: &Any) {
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
            agrees(value.local(), &value);
        }
        for item in statics() {
            let value = item.load();
            agrees(LocalAny::Static(item), &value);
            agrees(value.local(), &value);
        }
        agrees(LocalAny::Unit(0x61), &String::from_utf8("a").into());
    }

    #[test]
    fn a_nullish_receiver_throws() {
        let key = Index::Element(0);
        for value in [Any::undefined(), Nullish::Null.to_any()] {
            assert_throws(|| value.local().dot(key), error::nullish_to_object());
        }
        for item in [Nullish::Undefined, Nullish::Null].map(StaticAny::Nullish) {
            assert_throws(
                || LocalAny::Static(item).dot(key),
                error::nullish_to_object(),
            );
        }
        // a missing item is `undefined`, and reading it again throws
        let empty = Array::default().to_any();
        let missing = empty.local().dot(key);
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
            .local()
            .dot(Index::String(&NAME))
            .dot(Index::Element(0));
        let LocalAny::Ref(found) = found else {
            panic!("an item of a built array is seen in place");
        };
        assert!(core::ptr::eq(found, &*outer.lend(0)));
        let constant = Object::from_static(&FIELDS).to_any();
        let found = constant
            .local()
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
        let forms = [
            Values::Slice(&items),
            Values::Refs(&[&a, &b]),
            Values::Receiver(&a, &items[1..]),
            Values::Array(&array),
        ];
        for values in forms {
            assert_eq!(values.local(0).to_any(), a);
            assert_eq!(values.local(1).to_any(), b);
            assert_eq!(Any::local_argument(values, 1).to_any(), b);
            assert!(Any::local_argument(values, 2).to_any().is_undefined());
        }
        let values = Values::Array(&constant);
        assert_eq!(values.local(0).to_any(), 1.0.to_any());
        assert_eq!(
            values.local(1).to_any(),
            String::from_static(&TEXT).to_any()
        );
    }
}
