use core::ops::BitXor;

use crate::vm::{Any, numeric::Numeric};

impl BitXor for Any {
    type Output = Result<Any, Any>;

    fn bitxor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitxor)
    }
}
