use super::String;
use crate::vm::VAny;
use crate::{common::sized_index::SizedIndex, vm::position::clamped};

impl String {
    /// Whether `needle` occurs starting at code unit `k`.
    fn occurs_at(&self, needle: &String, k: u32) -> bool {
        let n = needle.length();
        u64::from(k) + u64::from(n) <= u64::from(self.length())
            && (0..n).all(|i| self.item(k + i) == needle.item(i))
    }

    /// The first position at or after `from` where `needle` occurs.
    pub(crate) fn find_from(&self, needle: &String, from: u32) -> Option<u32> {
        (from..=self.length()).find(|&k| self.occurs_at(needle, k))
    }

    /// `String.prototype.includes(search, pos)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.includes>): whether
    /// `ToString(search)` occurs at or after `pos`, clamped into the string.
    /// The search string converts before the position, as the algorithm
    /// orders them.
    pub(crate) fn includes(&self, search: VAny<'_>, pos: VAny<'_>) -> bool {
        self.index_of(search, pos).is_some()
    }

    /// `String.prototype.indexOf(search, pos)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.indexof>): the first
    /// position at or after `pos`, clamped, where `ToString(search)` occurs.
    /// An empty search string is found at the clamped `pos` itself.
    pub(crate) fn index_of(&self, search: VAny<'_>, pos: VAny<'_>) -> Option<u32> {
        // The shared conversion calls a needle's own `toString`/`valueOf`,
        // answers a function's text and refuses a function without one
        // (`error::function_text`). Every search in this file
        // converts its needle here.
        let needle = search.as_text();
        let from = clamped(pos.to_integer_or_infinity(), self.length());
        self.find_from(&needle, from)
    }

    /// `String.prototype.lastIndexOf(search, pos)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.lastindexof>): the last
    /// position at or before `pos` where `ToString(search)` occurs. `pos` is
    /// `ToNumber`ed first and `NaN` means the end, so a passed `undefined`
    /// and no argument agree — unlike `Array`'s `lastIndexOf`.
    pub(crate) fn last_index_of(&self, search: VAny<'_>, pos: VAny<'_>) -> Option<u32> {
        let needle = search.as_text();
        let number = f64::from(pos.to_number());
        let pos = if number.is_nan() {
            f64::INFINITY
        } else {
            f64::from(crate::vm::Number::from(number).to_integer_or_infinity())
        };
        let len = self.length();
        let last = len.checked_sub(needle.length())?;
        let start = clamped(pos, len).min(last);
        (0..=start).rev().find(|&k| self.occurs_at(&needle, k))
    }

    /// `String.prototype.endsWith(search, end)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.endswith>): whether
    /// `ToString(search)` occurs ending at `end`, clamped into the string, the
    /// length when `undefined`.
    pub(crate) fn ends_with(&self, search: VAny<'_>, end: VAny<'_>) -> bool {
        let needle = search.as_text();
        let len = self.length();
        let end = end
            .defined()
            .map(VAny::to_integer_or_infinity)
            .map_or(len, |k| clamped(k, len));
        end.checked_sub(needle.length())
            .is_some_and(|k| self.occurs_at(&needle, k))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::returns;
    use crate::vm::{
        Any, String, ToAny, ToObject, error, test::assert_throws, unstable::bigint_any,
    };

    fn s(v: &str) -> Any {
        String::from_utf8(v).into()
    }
    fn n(v: f64) -> Any {
        v.to_any()
    }
    /// `"function".indexOf(f)` would be `0` with the conversion's old
    /// placeholder text; JavaScript answers `-1`. A needle whose text is not
    /// known is refused instead. A needle with its own `toString` is
    /// searched for as what that method answers.
    #[test]
    fn converts_a_needle_through_the_shared_conversion() {
        let f = || returns(1.0.to_any());
        let hay: String = String::from_utf8("function");
        assert_throws(
            || hay.index_of(f().view(), Any::undefined().view()),
            error::function_text(),
        );
        let c = returns(String::from_utf8("c").into());
        let own: Any = [(String::from_utf8("toString"), c)].to_object().to_any();
        assert_eq!(hay.index_of(own.view(), Any::undefined().view()), Some(3));
    }

    #[test]
    fn index_of() {
        let abca: String = String::from_utf8("abca");
        assert_eq!(
            abca.index_of(s("a").view(), Any::undefined().view()),
            Some(0)
        );
        assert_eq!(abca.index_of(s("a").view(), n(1.0).view()), Some(3));
        assert_eq!(abca.index_of(s("z").view(), Any::undefined().view()), None);
        assert_eq!(abca.index_of(s("").view(), n(9.0).view()), Some(4));
        assert_eq!(
            abca.index_of(s("abcab").view(), Any::undefined().view()),
            None
        );
        assert!(abca.includes(s("bc").view(), n(-5.0).view()));
    }

    #[test]
    fn last_index_of() {
        let aa: String = String::from_utf8("aa");
        assert_eq!(
            aa.last_index_of(s("a").view(), Any::undefined().view()),
            Some(1)
        );
        assert_eq!(aa.last_index_of(s("a").view(), n(0.0).view()), Some(0));
        assert_eq!(aa.last_index_of(s("a").view(), n(f64::NAN).view()), Some(1));
        assert_eq!(aa.last_index_of(s("a").view(), n(-1.0).view()), Some(0));
        assert_eq!(
            aa.last_index_of(s("").view(), Any::undefined().view()),
            Some(2)
        );
        assert_eq!(
            aa.last_index_of(s("aaa").view(), Any::undefined().view()),
            None
        );
    }

    #[test]
    fn ends() {
        let abc: String = String::from_utf8("abc");
        assert!(abc.ends_with(s("b").view(), n(2.0).view()));
        assert!(abc.ends_with(s("c").view(), Any::undefined().view()));
        assert!(!abc.ends_with(s("abc").view(), n(2.0).view()));
    }

    #[test]
    fn bigint_position_throws() {
        let abc: String = String::from_utf8("abc");
        let one: Any = bigint_any(1);
        assert_throws(
            || abc.index_of(s("a").view(), one.view()),
            error::bigint_to_number(),
        );
        assert_throws(
            || abc.last_index_of(s("a").view(), one.view()),
            error::bigint_to_number(),
        );
    }
}
