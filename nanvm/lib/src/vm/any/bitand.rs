use core::ops::BitAnd;

use crate::vm::{Any, IVm, numeric::Numeric};

impl<A: IVm> BitAnd for Any<A> {
    type Output = Self;

    fn bitand(self, rhs: Self) -> Self::Output {
        self.numeric_op(rhs, Numeric::bitand)
    }
}
