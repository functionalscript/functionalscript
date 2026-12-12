use super::Any;

pub trait ToAny {
    fn to_any(self) -> Any
    where
        Self: Into<Any>,
    {
        self.into()
    }
}

impl<T> ToAny for T {}
