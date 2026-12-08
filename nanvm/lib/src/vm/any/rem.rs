use core::ops::Rem;

use crate::vm::{Any, numeric::Numeric};

impl Rem for Any {
    type Output = Result<Any, Any>;

    fn rem(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::rem)
    }
}
