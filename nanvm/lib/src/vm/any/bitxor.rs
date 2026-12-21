use core::ops::BitXor;

use crate::vm::{Any, numeric::Numeric};

impl BitXor for Any {
    type Output = Any;

    fn bitxor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitxor)
    }
}

impl BitXor for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn bitxor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitxor, |a, b| a.bitxor(b))
    }
}
