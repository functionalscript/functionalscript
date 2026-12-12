use super::String;
use crate::vm::{ToString, error, throw};

/// A new string of `len` code units from `units`, or the `RangeError` when
/// `len` is past the limit. The length is counted in `u64` by the caller,
/// from lengths it already holds, so a result that would not fit is refused
/// before anything is built rather than wrapped or truncated.
pub(crate) fn create(len: u64, units: impl IntoIterator<Item = u16>) -> String {
    if len > u64::from(u32::MAX) {
        throw(error::string_too_long());
    }
    units.into_iter().to_string()
}

#[cfg(test)]
mod tests {
    use super::create;
    use crate::vm::{String, error, test::assert_throws};

    #[test]
    fn limit() {
        let ab: String = create(2, [0x61, 0x62]);
        assert_eq!(ab, String::from_utf8("ab"));
        assert_eq!(create(u64::from(u32::MAX), []), String::from_utf8(""));
        assert_throws(
            || create(u64::from(u32::MAX) + 1, []),
            error::string_too_long(),
        );
    }
}
