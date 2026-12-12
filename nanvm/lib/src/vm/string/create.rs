use super::String;
use crate::vm::{IVm, ToString, error, throw};

/// A new string of `len` code units from `units`, or the `RangeError` when
/// `len` is past the limit. The length is counted in `u64` by the caller,
/// from lengths it already holds, so a result that would not fit is refused
/// before anything is built rather than wrapped or truncated.
pub(crate) fn create<A: IVm>(len: u64, units: impl IntoIterator<Item = u16>) -> String<A> {
    if len > u64::from(u32::MAX) {
        throw(error::string_too_long::<A>());
    }
    units.into_iter().to_string()
}

#[cfg(test)]
mod tests {
    use super::create;
    use crate::{
        naive::Naive,
        vm::{String, error, test::assert_throws},
    };

    type A = Naive;

    #[test]
    fn limit() {
        let ab: String<A> = create(2, [0x61, 0x62]);
        assert_eq!(ab, "ab".into());
        assert_eq!(create::<A>(u64::from(u32::MAX), []), "".into());
        assert_throws(
            || create::<A>(u64::from(u32::MAX) + 1, []),
            error::string_too_long(),
        );
    }
}
