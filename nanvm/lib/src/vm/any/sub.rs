use core::ops::Sub;

use crate::vm::{Any, numeric::Numeric};

impl Sub for Any {
    type Output = Any;

    fn sub(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::sub)
    }
}
