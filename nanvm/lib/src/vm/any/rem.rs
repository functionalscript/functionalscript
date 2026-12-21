use core::ops::Rem;

use crate::vm::{Any, numeric::Numeric};

impl Rem for Any {
    type Output = Any;

    fn rem(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::rem)
    }
}

impl Rem for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn rem(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::rem, |a, b| a.rem(b))
    }
}
