use crate::vm::{ContainerWrapper, String};

impl ContainerWrapper for String {
    type Internal = crate::vm::storage::String;
    fn internal(&self) -> &Self::Internal {
        &self.0
    }
}
