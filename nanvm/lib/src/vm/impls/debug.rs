use crate::common::sized_index::SizedIndex;
use crate::vm::{Any, Array, any::Ref, numeric::Numeric, primitive::Primitive};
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
        match self.unpack_ref() {
            Ref::Nullish(x) => x.fmt(f),
            Ref::Boolean(x) => x.fmt(f),
            Ref::Number(x) => x.fmt(f),
            Ref::String(x) => x.fmt(f),
            Ref::BigInt(x) => x.fmt(f),
            Ref::Object(x) => x.fmt(f),
            Ref::Array(x) => x.fmt(f),
            Ref::Function(x) => x.fmt(f),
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
