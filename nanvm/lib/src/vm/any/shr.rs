use core::ops::Shr;

use crate::vm::{Any, numeric::Numeric};

impl Shr for Any {
    type Output = Result<Any, Any>;

    fn shr(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shr)
    }
}
