use std::ops::Mul;

use crate::vm::{Any, numeric::Numeric};

impl Mul for Any {
    type Output = Any;

    fn mul(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::mul)
    }
}

impl Mul for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn mul(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::mul, |a, b| a.mul(b))
    }
}
