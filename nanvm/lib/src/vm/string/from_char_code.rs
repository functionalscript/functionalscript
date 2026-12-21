use super::String;
use crate::vm::{ToString, Values};

impl String {
    /// `String.fromCharCode(...args)`: ToUint16 of each argument, in order.
    /// Code units are preserved, including unpaired surrogates.
    pub fn from_char_code<'a>(args: impl Into<Values<'a>>) -> Self {
        let args = args.into();
        (0..args.len())
            .map(|i| args.view(i).to_number().to_uint32() as u16)
            .to_string()
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, String, ToAny, error, test::assert_throws};

    #[test]
    fn code_units_and_coercion() {
        let args: [Any; 8] = [
            5.0.to_any(),
            6.0.to_any(),
            (-1.5).to_any(),
            (0x1_0041 as f64).to_any(),
            (0xd800 as f64).to_any(),
            f64::NAN.to_any(),
            f64::INFINITY.to_any(),
            String::from_utf8("66").into(),
        ];
        let actual = String::from_char_code(&args);
        assert_eq!(
            actual.into_iter().collect::<Vec<_>>(),
            [5, 6, 0xffff, 0x41, 0xd800, 0, 0, 0x42]
        );
        assert_eq!(String::from_char_code(&[]).into_iter().count(), 0);
    }

    #[test]
    fn conversion_failure() {
        let args: [Any; 2] = [65.0.to_any(), crate::vm::BigInt::from(1u64).to_any()];
        assert_throws(|| String::from_char_code(&args), error::bigint_to_number());
    }
}
