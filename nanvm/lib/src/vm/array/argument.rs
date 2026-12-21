use super::Array;
use crate::vm::{Any, VAny, view::UNDEFINED};

impl Array {
    /// The `i`-th argument of a call whose arguments this array holds, or
    /// `undefined` past the end, as JavaScript binds a parameter the call
    /// left out. What a built-in and a compiled function's body read their
    /// fixed arguments with.
    pub fn argument<'a>(&'a self, i: u32) -> VAny<'a> {
        self.present(i).unwrap_or(UNDEFINED)
    }

    /// The `i`-th argument if the call passed one, `undefined` included,
    /// and `None` if it did not: for a reader whose answer depends on
    /// whether an argument is there, not only on its value —
    /// `lastIndexOf(x)` searches from the end, `lastIndexOf(x, undefined)`
    /// from `0`, and an effect's optional parameter is absent.
    pub fn present<'a>(&'a self, i: u32) -> Option<VAny<'a>> {
        self.as_slice().get(i as usize).map(Any::view)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, String, ToAny, ToArray};

    /// An argument the call passed is itself, `undefined` included; one
    /// past the end is `undefined`.
    #[test]
    fn argument() {
        let args = [
            1.0.to_any(),
            Any::undefined(),
            String::from_utf8("s").into(),
        ]
        .to_array();
        assert_eq!(*args.argument(0), 1.0.to_any());
        assert_eq!(*args.argument(1), Any::undefined());
        assert_eq!(*args.argument(2), String::from_utf8("s").into());
        assert_eq!(*args.argument(3), Any::undefined());
        assert_eq!(*args.argument(u32::MAX), Any::undefined());
        assert_eq!(*[].to_array().argument(0), Any::undefined());
    }

    /// An argument the call passed is there, `undefined` included; one
    /// past the end is not.
    #[test]
    fn present() {
        let args = [1.0.to_any(), Any::undefined()].to_array();
        assert_eq!(args.present(0).map(|v| v.to_any()), Some(1.0.to_any()));
        assert_eq!(args.present(1).map(|v| v.to_any()), Some(Any::undefined()));
        assert_eq!(args.present(2), None);
        assert_eq!([].to_array().present(0), None);
    }
}
