use core::cmp::Ordering;

use crate::{common::sized_index::SizedIndex, vm::String};

/// Lexicographic order by UTF-16 code unit — `String::lessThan`, the rule
/// `<` uses when both operands are strings. Not codepoint-aware: a
/// surrogate pair is compared unit by unit, the same as any other pair of
/// code units, never combined into one codepoint first.
impl PartialOrd for String {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Eq for String {}

impl Ord for String {
    fn cmp(&self, other: &Self) -> Ordering {
        self.clone().index_iter().cmp(other.clone())
    }
}

#[cfg(test)]
mod tests {

    use crate::vm::String;
    type T = super::String;

    fn s(v: &str) -> T {
        String::from_utf8(v)
    }

    #[test]
    fn equal_strings() {
        assert_eq!(s("abc").cmp(&s("abc")), core::cmp::Ordering::Equal);
    }

    #[test]
    fn shorter_prefix_is_less() {
        assert!(s("ab") < s("abc"));
        assert!(s("abc") > s("ab"));
    }

    #[test]
    fn first_differing_unit_decides() {
        assert!(s("10") < s("9"));
        assert!(s("a") < s("b"));
        assert!(s("B") < s("a"));
    }

    #[test]
    fn empty_string_is_least() {
        assert!(s("") < s("a"));
    }
}
