use core::ops::Shl;

use crate::vm::{Any, numeric::Numeric};

impl Shl for Any {
    type Output = Result<Any, Any>;

    fn shl(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::shl)
    }
}
