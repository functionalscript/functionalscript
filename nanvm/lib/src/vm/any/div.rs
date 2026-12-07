use core::ops::Div;

use crate::vm::{Any, numeric::Numeric};

impl Div for Any {
    type Output = Result<Any, Any>;

    fn div(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::div)
    }
}
