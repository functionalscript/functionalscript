use super::String;
use crate::vm::{Any, ToString, error};

/// A new string of `len` code units from `units`, or the `RangeError` when
/// `len` is past the limit. The length is counted in `u64` by the caller,
/// from lengths it already holds, so a result that would not fit is refused
/// before anything is built rather than wrapped or truncated.
pub(crate) fn create(len: u64, units: impl IntoIterator<Item = u16>) -> Result<String, Any> {
    if len > u64::from(u32::MAX) {
        return Err(error::string_too_long());
    }
    Ok(units.into_iter().to_string())
}

#[cfg(test)]
mod tests {
    use super::create;
    use crate::vm::{String, error};

    #[test]
    fn limit() {
        let ab: Result<String, _> = create(2, [0x61, 0x62]);
        assert_eq!(ab, Ok(crate::vm::String::from_utf8("ab")));
        assert!(create(u64::from(u32::MAX), []).is_ok());
        assert_eq!(
            create(u64::from(u32::MAX) + 1, []),
            Err(error::string_too_long())
        );
    }
}
