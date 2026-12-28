use core::{borrow::Borrow, iter::FusedIterator, ops::Range};
use std::collections::{BTreeMap, HashSet, btree_map::Entry};

use super::Object;
use crate::{
    common::sized_index::SizedIndex,
    vm::{ContainerWrapper, IComplex, Property, String, member_access::string_to_index},
};

/// The `u32` value of `k` if ECMAScript's own-property enumeration treats it
/// as an "array index" — the keys `JSON.stringify` (via
/// `[[OwnPropertyKeys]]`) lists first, ascending, ahead of every other key
/// in insertion order: [`string_to_index`]'s canonical index, except
/// `"4294967295"`, the one `ToUint32` value the spec carves out
/// (`ToUint32(key) != 2^32 - 1`).
///
/// [`Object::own_entries`] uses this to sort an object's array-index keys ahead
/// of the rest, by this value rather than by the key's own text — `"10"`
/// sorts after `"2"` numerically, the opposite of their lexicographic order.
fn array_index_value(k: &String) -> Option<u32> {
    string_to_index(k).filter(|&n| n != u32::MAX)
}

/// Check small lists for duplicate names in place. For larger static objects
/// each distinct string has its own descriptor, so its address identifies it.
const IN_PLACE: u32 = 16;

struct EntryIndex {
    first: u32,
    last: u32,
    sort_key: u32,
}

/// Own enumerable properties in ECMAScript order. The iterator retains the
/// object so a property value can be loaded when its entry is requested.
pub struct OwnEntries<T = Object> {
    object: T,
    remaining: Range<u32>,
    reordered: Option<Vec<EntryIndex>>,
}

impl<T: Borrow<Object>> OwnEntries<T> {
    fn new(object: T) -> Self {
        let reordered =
            (!object.borrow().lists_own_entries()).then(|| object.borrow().ordered_indices());
        let len = reordered
            .as_ref()
            .map_or_else(|| object.borrow().length(), |order| order.len() as u32);
        OwnEntries {
            object,
            remaining: 0..len,
            reordered,
        }
    }

    fn key_index(&self, position: u32) -> u32 {
        self.reordered
            .as_ref()
            .map_or(position, |order| order[position as usize].first)
    }

    fn value_index(&self, position: u32) -> u32 {
        self.reordered
            .as_ref()
            .map_or(position, |order| order[position as usize].last)
    }

    fn position_at(&self, index: u32) -> u32 {
        self.remaining
            .clone()
            .nth(index as usize)
            .expect("own-entry index out of bounds")
    }

    /// The key at an offset from the current position. Panics out of bounds.
    pub fn key_at(&self, index: u32) -> String {
        self.object
            .borrow()
            .key_at(self.key_index(self.position_at(index)))
    }

    /// The value at an offset from the current position. Panics out of bounds.
    pub fn value_at<'a>(&'a self, index: u32) -> crate::vm::VAny<'a> {
        self.object
            .borrow()
            .value_at(self.value_index(self.position_at(index)))
    }

    /// The remaining keys in order, without loading their values.
    pub fn keys(self) -> impl ExactSizeIterator<Item = String> + FusedIterator {
        self.remaining
            .clone()
            .map(move |position| self.object.borrow().key_at(self.key_index(position)))
    }
}

impl<T: Borrow<Object>> Iterator for OwnEntries<T> {
    type Item = Property;

    fn next(&mut self) -> Option<Property> {
        self.nth(0)
    }

    fn nth(&mut self, n: usize) -> Option<Property> {
        let position = self.remaining.nth(n)?;
        Some((
            self.object.borrow().key_at(self.key_index(position)),
            self.object
                .borrow()
                .value_at(self.value_index(position))
                .to_any(),
        ))
    }

    fn last(mut self) -> Option<Self::Item> {
        let offset = self.len().checked_sub(1)?;
        self.nth(offset)
    }

    fn count(self) -> usize {
        self.remaining.len()
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        self.remaining.size_hint()
    }
}

impl<T: Borrow<Object>> ExactSizeIterator for OwnEntries<T> {}
impl<T: Borrow<Object>> FusedIterator for OwnEntries<T> {}

impl Object {
    /// Whether the property list, as it was written, already is
    /// [`Object::own_entries`]: each key once, array-index keys first and
    /// ascending, so a read by position or by key reads it in place, with
    /// no reordering. For a large dynamic object the enumeration builds an
    /// index instead of checking all pairs of property names.
    ///
    /// ```
    /// use nanvm_lib::vm::{Object, String, ToAny, ToObject};
    /// let of = |keys: &[&str]| -> Object {
    ///     keys.iter().map(|k| (String::from_utf8(k), true.to_any())).collect::<Vec<_>>().to_object()
    /// };
    /// assert!(of(&["1", "2", "b", "a"]).lists_own_entries());
    /// assert!(!of(&["2", "1"]).lists_own_entries());
    /// assert!(!of(&["b", "1"]).lists_own_entries());
    /// assert!(!of(&["b", "a", "b"]).lists_own_entries());
    /// assert!(!of(&["1", "1"]).lists_own_entries());
    /// ```
    pub fn lists_own_entries(&self) -> bool {
        let n = self.length();
        // The keys of a constant are literals, and two literals are one
        // string exactly when they are one constant.
        let mut large_static = if n <= IN_PLACE {
            None
        } else if self.0.is_constant() {
            Some(HashSet::new())
        } else {
            return false;
        };
        let mut last: Option<u32> = None;
        let mut other = false;
        for i in 0..n {
            let k = self.key_at(i);
            match array_index_value(&k) {
                Some(v) => {
                    if other || last.is_some_and(|l| l >= v) {
                        return false;
                    }
                    last = Some(v);
                }
                None => {
                    let duplicate = match &mut large_static {
                        Some(seen) => !seen.insert((k.internal().address(), k.length())),
                        None => (0..i).any(|j| self.key_at(j) == k),
                    };
                    if duplicate {
                        return false;
                    }
                    other = true;
                }
            }
        }
        true
    }

    /// The own enumerable string-keyed entries, as `[[OwnPropertyKeys]]`
    /// lists them: each key once, holding its *last* value at its *first*
    /// position, array-index keys first, ascending by value, then every
    /// other key in insertion order. The one view `JSON.stringify` writes
    /// and an object spread copies (`Any::to_json`, `Any::object_spread`),
    /// so the two cannot disagree on order.
    ///
    /// An ordered list with unique keys can be read directly. When the
    /// original list needs normalization, the iterator indexes keys by their
    /// first position and values by their last write. Both paths load a
    /// value only when the caller asks for it.
    ///
    /// ```
    /// use nanvm_lib::vm::{Any, Object, String, ToAny, ToObject};
    /// fn own_entries_test() {
    ///     let o: Object = [
    ///         (String::from_utf8("b"), true.to_any()),
    ///         (String::from_utf8("1"), true.to_any()),
    ///         (String::from_utf8("b"), false.to_any()),
    ///     ].to_object();
    ///     let keys: Vec<String> = o.own_entries().keys().collect();
    ///     assert_eq!(keys, [String::from_utf8("1"), String::from_utf8("b")]);
    /// }
    /// own_entries_test();
    /// ```
    pub fn own_entries(&self) -> OwnEntries {
        self.clone().into_own_entries()
    }

    pub(in crate::vm) fn into_own_entries(self) -> OwnEntries {
        OwnEntries::new(self)
    }

    pub(in crate::vm) fn borrowed_entries(&self) -> impl ExactSizeIterator<Item = Property> + '_ {
        OwnEntries::new(self)
    }

    fn ordered_indices(&self) -> Vec<EntryIndex> {
        let mut slots: BTreeMap<String, usize> = BTreeMap::new();
        let mut order: Vec<EntryIndex> = Vec::new();
        for i in 0..self.length() {
            match slots.entry(self.key_at(i)) {
                Entry::Occupied(slot) => order[*slot.get()].last = i,
                Entry::Vacant(slot) => {
                    let sort_key = array_index_value(slot.key()).unwrap_or(u32::MAX);
                    slot.insert(order.len());
                    order.push(EntryIndex {
                        first: i,
                        last: i,
                        sort_key,
                    });
                }
            }
        }
        // Array indices stop at u32::MAX - 1. Stable sorting keeps all
        // non-index keys, whose sort key is u32::MAX, in insertion order.
        order.sort_by_key(|entry| entry.sort_key);
        order
    }
}

#[cfg(test)]
mod tests {
    use super::array_index_value;
    use crate::vm::{
        Object, StaticString, String, ToAny, ToObject, ascii, member_access::string_to_index,
    };

    static LETTERS: [u8; 17] = *b"abcdefghijklmnopq";

    /// The key of letter `i`: one byte of `LETTERS`, so each key has an
    /// address of its own.
    const fn letter(i: usize) -> StaticString {
        ascii(core::slice::from_ref(&LETTERS[i]))
    }

    /// `array_index_value` is `string_to_index` but for one key,
    /// `"4294967295"`: an element read's index, never an own-key ordering's.
    #[test]
    fn array_index_value_is_string_to_index_but_for_u32_max() {
        let long = "1".repeat(40);
        let cases: [(&str, Option<u32>); 14] = [
            ("", None),
            ("0", Some(0)),
            ("00", None),
            ("01", None),
            ("7", Some(7)),
            ("10", Some(10)),
            ("a", None),
            ("1a", None),
            ("\u{0661}", None),
            ("\u{FF11}", None),
            ("4294967294", Some(u32::MAX - 1)),
            ("4294967295", None),
            ("4294967296", None),
            (long.as_str(), None),
        ];
        for (key, expected) in cases {
            let k: String = String::from_utf8(key);
            assert_eq!(array_index_value(&k), expected, "{key:?}");
            let scanned = if key == "4294967295" {
                Some(u32::MAX)
            } else {
                expected
            };
            assert_eq!(string_to_index(&k), scanned, "{key:?}");
        }
    }

    #[test]
    fn large_static_enumeration_reads_in_place() {
        use crate::vm::{Any, StaticAny, StaticObject};

        static OBJECT: StaticObject<17> = StaticObject::new([
            (&letter(0), StaticAny::number(0.0)),
            (&letter(1), StaticAny::number(1.0)),
            (&letter(2), StaticAny::number(2.0)),
            (&letter(3), StaticAny::number(3.0)),
            (&letter(4), StaticAny::number(4.0)),
            (&letter(5), StaticAny::number(5.0)),
            (&letter(6), StaticAny::number(6.0)),
            (&letter(7), StaticAny::number(7.0)),
            (&letter(8), StaticAny::number(8.0)),
            (&letter(9), StaticAny::number(9.0)),
            (&letter(10), StaticAny::number(10.0)),
            (&letter(11), StaticAny::number(11.0)),
            (&letter(12), StaticAny::number(12.0)),
            (&letter(13), StaticAny::number(13.0)),
            (&letter(14), StaticAny::number(14.0)),
            (&letter(15), StaticAny::number(15.0)),
            (&letter(16), StaticAny::number(16.0)),
        ]);
        let object = Object::from_static(&OBJECT);
        let mut entries = object.own_entries();
        assert_eq!(entries.len(), 17);
        assert_eq!(entries.key_at(16), String::from_utf8("q"));
        assert_eq!(object.own_entries().count(), 17);
        assert_eq!(
            object.own_entries().keys().last(),
            Some(String::from_utf8("q"))
        );
        assert_eq!(
            entries.nth(15),
            Some((String::from_utf8("p"), Any::from(15.0)))
        );
        assert_eq!(entries.len(), 1);
        assert_eq!(*entries.value_at(0), Any::from(16.0));
        assert_eq!(Any::from(object.clone()).object_spread().count(), 17);
        assert_eq!(
            Any::from(object).object_spread().nth(16),
            Some((String::from_utf8("q"), Any::from(16.0)))
        );
    }

    #[test]
    fn last_reads_the_last_remaining_property() {
        use crate::vm::{Any, Property, StaticAny, StaticObject};

        static OBJECT: StaticObject<3> = StaticObject::new([
            (&letter(0), StaticAny::number(1.0)),
            (&letter(1), StaticAny::number(2.0)),
            (&letter(2), StaticAny::number(3.0)),
        ]);

        fn check<I: Iterator<Item = Property>>(entries: impl Fn() -> I) {
            let mut partial = entries();
            assert_eq!(
                partial.next(),
                Some((String::from_utf8("a"), Any::from(1.0)))
            );
            assert_eq!(
                partial.last(),
                Some((String::from_utf8("c"), Any::from(3.0)))
            );

            let mut exhausted = entries();
            assert_eq!(exhausted.nth(3), None);
            assert_eq!(exhausted.last(), None);
        }

        let object = Object::from_static(&OBJECT);
        check(|| object.own_entries());
        check(|| Any::from(object.clone()).object_spread());
    }

    #[test]
    fn noncanonical_static_enumeration_indexes_first_key_and_last_value() {
        use crate::vm::{Any, StaticAny, StaticObject};

        static NAME: StaticString = {
            static UNITS: [u8; 4] = *b"name";
            ascii(&UNITS)
        };
        static TEN: [u8; 2] = *b"10";
        static TWO: [u8; 1] = *b"2";
        static OBJECT: StaticObject<4> = StaticObject::new([
            (&NAME, StaticAny::boolean(false)),
            (&ascii(&TEN), StaticAny::number(10.0)),
            (&NAME, StaticAny::boolean(true)),
            (&ascii(&TWO), StaticAny::number(2.0)),
        ]);
        static REPEATED: StaticObject<17> =
            StaticObject::new([const { (&NAME, StaticAny::boolean(false)) }; 17]);
        let entries = Object::from_static(&OBJECT).own_entries();
        assert_eq!(Object::from_static(&REPEATED).own_entries().len(), 1);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries.key_at(0), String::from_utf8("2"));
        assert_eq!(entries.key_at(1), String::from_utf8("10"));
        assert_eq!(entries.key_at(2), String::from_utf8("name"));
        assert_eq!(*entries.value_at(2), Any::from(true));
    }

    const SIZE: u32 = 100_000;

    fn key(i: u32) -> String {
        String::from_utf8(format!("k{i}").as_str())
    }

    /// A size where a scan per key, quadratic, ran for seconds: one pass
    /// keeps every key, in insertion order.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn many_distinct_keys() {
        let o: Object = (0..SIZE)
            .map(|i| (key(i), f64::from(i).to_any()))
            .to_object();
        let entries = o.own_entries();
        assert_eq!(entries.len(), SIZE as usize);
        for (i, (k, v)) in (0..SIZE).zip(entries) {
            assert_eq!(k, key(i));
            assert_eq!(v, f64::from(i).to_any());
        }
    }

    /// Every key written twice, the whole list over again: each key once,
    /// at its first position, holding the second write.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn many_repeated_keys() {
        let o: Object = (0..2 * SIZE)
            .map(|i| (key(i % SIZE), f64::from(i).to_any()))
            .to_object();
        let entries = o.own_entries();
        assert_eq!(entries.len(), SIZE as usize);
        for (i, (k, v)) in (0..SIZE).zip(entries) {
            assert_eq!(k, key(i));
            assert_eq!(v, f64::from(SIZE + i).to_any());
        }
    }
}
