use crate::common::sized_index::SizedIndex;
use crate::vm::{
    Any, Array, Unpacked, container_fmt::container_fmt, impls::unpack, numeric::Numeric,
    primitive::Primitive,
};
use core::fmt::{Debug, Formatter, Result};

impl Debug for Any {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        self.with_unpacked(|v| v.fmt(f))
    }
}

impl Debug for Array {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        container_fmt((0..self.length()).map(|i| &self[i]), '[', ']', f)
    }
}

impl Debug for Unpacked {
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
        unpack(self).fmt(f)
    }
}

impl Debug for Numeric {
    fn fmt(&self, f: &mut Formatter<'_>) -> Result {
        unpack(self).fmt(f)
    }
}
