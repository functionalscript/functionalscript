use super::Any;
use crate::vm::Unpacked;

impl From<Any> for Unpacked {
    fn from(v: Any) -> Self {
        #[cfg(test)]
        super::inspection_test::record_owned_access();
        v.0
    }
}

impl From<Unpacked> for Any {
    fn from(value: Unpacked) -> Self {
        Any(value)
    }
}
