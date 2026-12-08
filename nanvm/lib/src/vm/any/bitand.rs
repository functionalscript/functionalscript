use core::ops::BitAnd;

use crate::vm::{Any, numeric::Numeric};

impl BitAnd for Any {
    type Output = Result<Any, Any>;

    fn bitand(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitand)
    }
}
