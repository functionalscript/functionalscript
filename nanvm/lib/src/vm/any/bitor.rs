use core::ops::BitOr;

use crate::vm::{Any, numeric::Numeric};

impl BitOr for Any {
    type Output = Result<Any, Any>;

    fn bitor(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitor)
    }
}
