use core::ops::Neg;

use crate::vm::Any;

impl Neg for Any {
    type Output = Any;
    fn neg(self) -> Self::Output {
        // https://tc39.es/ecma262/#sec-unary-minus-operator
        (-self.to_numeric()).into()
    }
}

impl Neg for crate::vm::ViewAny<'_> {
    type Output = Any;
    fn neg(self) -> Self::Output {
        // https://tc39.es/ecma262/#sec-unary-minus-operator
        match self.unpack_ref() {
            crate::vm::Ref::BigInt(b) => (-b).into(),
            _ => (-self.to_numeric()).into(),
        }
    }
}

#[cfg(test)]
mod test {

    #[test]
    fn test_neg_zero() {
        let z = 0.0f64;
        let nz = -z;
        assert_ne!(z.to_bits(), nz.to_bits());
    }
}
