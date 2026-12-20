use core::ops::Div;

use crate::vm::{Any, numeric::Numeric};

impl Div for Any {
    type Output = Any;

    fn div(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::div)
    }
}

impl Div for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn div(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::div, |a, b| a.div(b))
    }
}
