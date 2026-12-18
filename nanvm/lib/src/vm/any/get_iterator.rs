use crate::vm::{Any, IteratorRecord, error};
use crate::vm::{Array, Ref};

impl Any {
    /// ECMAScript's `GetIterator(self, sync)`
    /// (<https://tc39.es/ecma262/#sec-getiterator>), restricted to the values
    /// a FunctionalScript module can build: an array's elements, or a
    /// string's code points, each a string. Every other value — `null`,
    /// `undefined`, a boolean, a number, a `bigint`, an object, a function —
    /// is not iterable, and the `TypeError` is raised here, before any
    /// element. No object is iterable: a module cannot spell
    /// `Symbol.iterator`.
    ///
    /// The one protocol behind array spread, call spread and array
    /// destructuring. Not `Array::concat`, which keeps a non-array item
    /// whole: `[...'ab']` is `['a', 'b']`, not `['ab']`, and `[...{}]`
    /// throws.
    pub fn get_iterator(self) -> IteratorRecord {
        match self.unpack_ref() {
            Ref::Array(_) => IteratorRecord::Array(self.cast::<Array>().into_iter()),
            Ref::String(_) => IteratorRecord::String {
                string: self.cast(),
                next: 0,
            },
            _ => crate::vm::throw(error::not_iterable()),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::{
        Any, Nullish, String, ToAny, ToArray, ToObject, error,
        unstable::{bigint_any, f64_any},
    };

    /// Every value that is not an array or a string throws, an empty object
    /// included: `[...1]`, `[...null]`, `[...{}]`.
    #[test]
    fn not_iterable() {
        let values: [Any; 8] = [
            Nullish::Null.to_any(),
            Any::undefined(),
            true.to_any(),
            f64_any(0x3ff0_0000_0000_0000),
            bigint_any(1),
            [].to_object().to_any(),
            [(String::from_utf8("0"), 1.0.to_any())]
                .to_object()
                .to_any(),
            Function::static_function(|_, _| Any::undefined(), 0, [].to_array(), None).to_any(),
        ];
        for v in values {
            crate::vm::test::assert_throws(|| v.get_iterator(), error::not_iterable());
        }
    }

    #[test]
    fn iterable() {
        let empty: Any = String::from_utf8("").into();
        assert_eq!(empty.get_iterator().count(), 0);
        let array: Any = [].to_array().to_any();
        assert_eq!(array.get_iterator().count(), 0);
    }
}
