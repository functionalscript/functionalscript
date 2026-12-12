use crate::vm::{BigInt, ContainerWrapper};

impl ContainerWrapper for BigInt {
    type Internal = crate::vm::storage::BigInt;
    fn internal(&self) -> &Self::Internal {
        &self.0
    }
}
