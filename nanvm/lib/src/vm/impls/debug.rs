use crate::common::sized_index::SizedIndex;
use crate::vm::{Any, Array, container_fmt::container_fmt, numeric::Numeric, primitive::Primitive};
use core::fmt::{Debug, Formatter, Result};

impl Debug for Array {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        container_fmt((0..self.length()).map(|i| &self[i]), '[', ']', f)
    }
}

impl Debug for Any {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        match self {
            Self::Nullish(x) => x.fmt(f),
            Self::Boolean(x) => x.fmt(f),
            Self::Number(x) => x.fmt(f),
            Self::String(x) => x.fmt(f),
            Self::BigInt(x) => x.fmt(f),
            Self::Object(x) => x.fmt(f),
            Self::Array(x) => x.fmt(f),
            Self::Function(x) => x.fmt(f),
        }
    }
}

impl Debug for Primitive {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        match self {
            Self::Nullish(value) => value.fmt(f),
            Self::Boolean(value) => value.fmt(f),
            Self::Number(value) => value.fmt(f),
            Self::String(value) => value.fmt(f),
            Self::BigInt(value) => value.fmt(f),
        }
    }
}

impl Debug for Numeric {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        match self {
            Self::Number(value) => value.fmt(f),
            Self::BigInt(value) => value.fmt(f),
        }
    }
}
