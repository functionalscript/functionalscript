use crate::vm::{Number, StaticString};

/// A compiled property operand. The generator resolves literal names and
/// recognizes exact unsigned integer literals before the program runs.
/// A computed `Number` can still be fractional, negative or nonfinite.
#[derive(Clone, Copy)]
pub enum Index {
    String(&'static StaticString),
    Number(Number),
    Element(u32),
}
