use std::ops::Mul;

use crate::vm::{Any, numeric::Numeric};

impl Mul for Any {
    type Output = Result<Any, Any>;

    fn mul(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::mul)
    }
}
