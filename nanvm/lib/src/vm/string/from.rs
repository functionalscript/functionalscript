use crate::common::sized_index::SizedIndex;
use crate::vm::{String, ToString};

impl String {
    pub(crate) fn code_units(&self) -> impl Iterator<Item = u16> + '_ {
        (0..self.length()).map(|i| self.item(i))
    }

    /// Encode host UTF-8 text into VM UTF-16 code units.
    pub fn from_utf8(value: &str) -> Self {
        if value.is_empty() {
            Self::default()
        } else {
            value.encode_utf16().to_string()
        }
    }
}

/// Lossy: a lone surrogate, which a JavaScript string may hold and a Rust
/// string cannot, becomes U+FFFD. Use `char::decode_utf16` directly where a
/// lone surrogate must be told apart from a real U+FFFD.
impl From<&String> for std::string::String {
    fn from(value: &String) -> Self {
        char::decode_utf16(value.code_units())
            .map(|r| r.unwrap_or(char::REPLACEMENT_CHARACTER))
            .collect()
    }
}

impl From<String> for std::string::String {
    fn from(value: String) -> Self {
        Self::from(&value)
    }
}
