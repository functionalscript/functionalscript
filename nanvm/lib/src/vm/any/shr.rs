use core::ops::Shr;

use crate::vm::{Any, numeric::Numeric};

impl Shr for Any {
    type Output = Any;

    fn shr(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shr)
    }
}

impl Shr for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn shr(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shr, |a, b| a.shr(b))
    }
}
