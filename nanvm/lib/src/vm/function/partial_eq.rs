use crate::vm::Function;

/// Identity: a function is its own value, by reference.
impl PartialEq for Function {
    fn eq(&self, other: &Self) -> bool {
        self.address() == other.address()
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Function, ToArray};

    fn closure() -> Function {
        Function::static_function(|_, _| Ok(Any::undefined()), 0, [].to_array(), None)
    }

    /// Two closures from one code are two functions, and a clone is the
    /// same one: `(() => 1) === (() => 1)` is `false`.
    #[test]
    fn closures_by_reference() {
        let f = closure();
        assert_ne!(f, closure());
        assert_eq!(f.clone(), f);
    }
}
