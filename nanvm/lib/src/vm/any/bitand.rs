use core::ops::BitAnd;

use crate::vm::{Any, numeric::Numeric};

impl BitAnd for Any {
    type Output = Any;

    fn bitand(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitand)
    }
}

impl BitAnd for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn bitand(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitand, |a, b| a.bitand(b))
    }
}
