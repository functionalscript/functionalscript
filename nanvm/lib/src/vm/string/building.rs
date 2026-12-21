use super::{String, create::create};
use crate::vm::VAny;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        ToString,
        ecma_whitespace::is_ecma_whitespace,
        error,
        position::{clamped, relative_range},
        throw,
    },
};

/// Whether the code unit `u` is ECMAScript `WhiteSpace` or `LineTerminator`.
/// Every such character is one code unit, so a surrogate never is.
fn is_space(u: u16) -> bool {
    char::from_u32(u32::from(u)).is_some_and(is_ecma_whitespace)
}

impl String {
    /// The code units from `from` up to, not including, `to`.
    fn units(&self, from: u32, to: u32) -> String {
        (from..to.max(from)).map(|i| self.item(i)).to_string()
    }

    /// `String.prototype.slice(start, end)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.slice>): the code units
    /// in the [`relative_range`] `start` and `end` name.
    pub(crate) fn slice(&self, start: VAny<'_>, end: VAny<'_>) -> String {
        let range = relative_range(start, end, self.length());
        self.units(range.start, range.end)
    }

    /// `String.prototype.substring(start, end)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.substring>): the code
    /// units between two positions never counted from the end, each clamped
    /// into the string and swapped if `start` is past `end`; the end is the
    /// length when `undefined`.
    pub(crate) fn substring(&self, start: VAny<'_>, end: VAny<'_>) -> String {
        let len = self.length();
        let start = clamped(start.to_integer_or_infinity(), len);
        let end = end
            .defined()
            .map(VAny::to_integer_or_infinity)
            .map_or(len, |k| clamped(k, len));
        self.units(start.min(end), start.max(end))
    }

    /// `String.prototype.repeat(count)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.repeat>): the receiver
    /// `count` times. A negative or infinite count is a `RangeError`, even on
    /// `""`, as it is in JavaScript.
    pub(crate) fn repeat(&self, count: VAny<'_>) -> String {
        let n = count.to_integer_or_infinity();
        if n < 0.0 || n.is_infinite() {
            throw(error::invalid_count());
        }
        if n == 0.0 || self.length() == 0 {
            return String::from_static(&crate::vm::known_strings::EMPTY);
        }
        let len = u64::from(self.length()).saturating_mul(n as u64);
        create(len, (0..n as u64).flat_map(|_| self.clone()))
    }

    /// `String.prototype.padStart(len, fill)` and `padEnd`
    /// (<https://tc39.es/ecma262/#sec-stringpaddingbuiltinsimpl>): the
    /// receiver padded to `ToLength(len)` code units with `fill` repeated and
    /// cut to fit, at the start or the end. No padding when the target is
    /// not above the length, and then `fill` is not even converted. `fill` is
    /// `" "` when `undefined`, else its `ToString` — `null` pads with
    /// `"null"` — and an empty `fill` pads nothing.
    pub(crate) fn pad(&self, target: VAny<'_>, fill: VAny<'_>, at_start: bool) -> String {
        let len = self.length();
        let target = target
            .to_integer_or_infinity()
            .clamp(0.0, 9_007_199_254_740_991.0);
        if target <= f64::from(len) {
            return self.clone();
        }
        let fill: String = fill
            .defined()
            .map(VAny::string_value)
            .unwrap_or_else(|| String::from_static(&crate::vm::known_strings::SPACE));
        if fill.length() == 0 {
            return self.clone();
        }
        let target = target as u64;
        let padding =
            (0..target - u64::from(len)).map(|i| fill.item((i % u64::from(fill.length())) as u32));
        if at_start {
            create(target, padding.chain(self.clone()))
        } else {
            create(target, self.clone().into_iter().chain(padding))
        }
    }

    /// `String.prototype.trim()`, `trimStart()` and `trimEnd()`
    /// (<https://tc39.es/ecma262/#sec-trimstring>): the receiver without the
    /// ECMAScript `WhiteSpace` and `LineTerminator` at the chosen ends — the
    /// set `Number("…")` trims, `is_ecma_whitespace`.
    pub(crate) fn trim(&self, start: bool, end: bool) -> String {
        let len = self.length();
        let from = if start {
            (0..len).find(|&i| !is_space(self.item(i))).unwrap_or(len)
        } else {
            0
        };
        let to = if end {
            (from..len)
                .rev()
                .find(|&i| !is_space(self.item(i)))
                .map_or(from, |i| i + 1)
        } else {
            len
        };
        self.units(from, to)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Nullish, String, ToAny, error, test::assert_throws};

    fn n(v: f64) -> Any {
        v.to_any()
    }
    fn s(v: &str) -> String {
        String::from_utf8(v)
    }

    #[test]
    fn slice_and_substring() {
        assert_eq!(s("abcdef").slice(n(-3.0).view(), n(-1.0).view()), s("de"));
        assert_eq!(
            s("abc").slice(n(1.0).view(), Any::undefined().view()),
            s("bc")
        );
        assert_eq!(s("abc").slice(n(2.0).view(), n(1.0).view()), s(""));
        assert_eq!(
            s("abcdef").substring(n(4.0).view(), n(1.0).view()),
            s("bcd")
        );
        assert_eq!(
            s("abc").substring(n(-1.0).view(), Any::undefined().view()),
            s("abc")
        );
        assert_eq!(
            s("abc").substring(n(f64::NAN).view(), n(2.0).view()),
            s("ab")
        );
    }

    #[test]
    fn repeat() {
        assert_eq!(s("ab").repeat(n(2.9).view()), s("abab"));
        assert_eq!(s("ab").repeat(n(0.0).view()), s(""));
        assert_throws(|| s("a").repeat(n(-1.0).view()), error::invalid_count());
        assert_throws(
            || s("").repeat(n(f64::INFINITY).view()),
            error::invalid_count(),
        );
        assert_eq!(s("").repeat(n(1e300).view()), s(""));
        assert_throws(
            || s("ab").repeat(n(4_294_967_295.0).view()),
            error::string_too_long(),
        );
    }

    #[test]
    fn pad() {
        assert_eq!(
            s("5").pad(
                n(3.0).view(),
                Any::from(String::from_utf8("0")).view(),
                true
            ),
            s("005")
        );
        assert_eq!(
            s("abc").pad(
                n(8.0).view(),
                Any::from(String::from_utf8("xy")).view(),
                true
            ),
            s("xyxyxabc")
        );
        assert_eq!(
            s("a").pad(n(3.0).view(), Any::undefined().view(), false),
            s("a  ")
        );
        assert_eq!(
            s("a").pad(
                n(5.0).view(),
                Any::from(String::from_utf8("")).view(),
                false
            ),
            s("a")
        );
        assert_eq!(
            s("abc").pad(
                n(-1.0).view(),
                Any::from(String::from_utf8("x")).view(),
                true
            ),
            s("abc")
        );
        assert_eq!(
            s("a").pad(n(3.0).view(), Nullish::Null.to_any().view(), true),
            s("nua")
        );
    }

    #[test]
    fn trim() {
        let padded = s(" \t\u{FEFF}a b\u{3000}\n");
        assert_eq!(padded.trim(true, true), s("a b"));
        assert_eq!(padded.trim(true, false), s("a b\u{3000}\n"));
        assert_eq!(padded.trim(false, true), s(" \t\u{FEFF}a b"));
        assert_eq!(s("  ").trim(true, true), s(""));
    }
}
