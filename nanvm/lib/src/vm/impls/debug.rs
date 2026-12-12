use crate::common::sized_index::SizedIndex;
use crate::vm::{Any, Array, numeric::Numeric, primitive::Primitive};
use core::fmt::{Debug, Formatter, Result};

impl Debug for Array {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        f.write_str("[")?;
        for i in 0..self.length() {
            if i != 0 {
                f.write_str(",")?;
            }
            self.with_item(i, |v| v.fmt(f))?;
        }
        f.write_str("]")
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
