use core::ops::Shl;

use crate::vm::{Any, numeric::Numeric};

impl Shl for Any {
    type Output = Any;

    fn shl(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shl)
    }
}

impl Shl for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn shl(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shl, |a, b| a.shl(b))
    }
}
