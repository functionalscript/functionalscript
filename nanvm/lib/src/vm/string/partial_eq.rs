use crate::vm::{IContainer, String};

impl PartialEq for String {
    fn eq(&self, other: &Self) -> bool {
        self.0
            .literal_eq(&other.0)
            .unwrap_or_else(|| self.0.items_eq(&other.0))
    }
}
