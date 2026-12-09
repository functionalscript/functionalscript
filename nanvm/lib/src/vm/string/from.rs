use crate::vm::{Any, String, ToAny, ToString};

impl From<&str> for String {
    fn from(value: &str) -> Self {
        if value.is_empty() {
            Self::default()
        } else {
            value.encode_utf16().to_string()
        }
    }
}

impl From<&str> for Any {
    fn from(value: &str) -> Self {
        let s: String = value.into();
        s.to_any()
    }
}

/// Lossy: a lone surrogate, which a JavaScript string may hold and a Rust
/// string cannot, becomes U+FFFD. Use `char::decode_utf16` directly where a
/// lone surrogate must be told apart from a real U+FFFD.
impl From<String> for std::string::String {
    fn from(value: String) -> Self {
        char::decode_utf16(value)
            .map(|r| r.unwrap_or(char::REPLACEMENT_CHARACTER))
            .collect()
    }
}
