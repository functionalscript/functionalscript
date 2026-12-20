use core::ops::BitOr;

use crate::vm::{Any, numeric::Numeric};

impl BitOr for Any {
    type Output = Any;

    fn bitor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitor)
    }
}

impl BitOr for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn bitor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitor, |a, b| a.bitor(b))
    }
}
