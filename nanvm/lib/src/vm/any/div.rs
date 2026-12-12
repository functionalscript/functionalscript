use core::ops::Div;

use crate::vm::{Any, IVm, numeric::Numeric};

impl<A: IVm> Div for Any<A> {
    type Output = Self;

    fn div(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::div)
    }
}
