use super::Array;
use core::mem;

use crate::vm::{Ref, String, ToString, ViewAny};

impl Array {
    /// `Array.prototype.join(separator)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.join>) over a
    /// separator already converted: the elements converted to strings and
    /// joined by it, `undefined` and `null` as the empty string and every
    /// other element by `ToString`. A throw stops the conversion immediately.
    /// A nested array converts through its own `toString`, which joins with `","`.
    /// `Array.prototype.toString` is this with `","` too, and the `String(a)`
    /// conversion of an array (`vm/primitive_coercion.rs`) calls it, so the
    /// two cannot disagree.
    ///
    /// Nesting is walked on a heap stack and the text goes into one buffer. An
    /// element that is an array is not converted by a call but by a frame of
    /// its own, its elements joined by `","` straight into the buffer, since an
    /// array cannot own a `toString` and a nested array's conversion is always
    /// this.
    ///
    /// A consuming wrapper, including
    /// `String(a)`, can overflow when it releases a sole-owned deep
    /// receiver. See `nanvm/lib/todo/array-deep-nesting.md`.
    pub(crate) fn join(&self, separator: &String) -> String {
        let comma: String = String::from_static(&crate::vm::known_strings::COMMA);
        let mut out: Vec<u16> = Vec::new();
        let mut stack = vec![Frame::new(self, separator)];
        while let Some(frame) = stack.last_mut() {
            match frame.items.next() {
                Some(v) => {
                    if !mem::replace(&mut frame.first, false) {
                        out.extend(frame.separator.code_units());
                    }
                    match v.unpack_ref() {
                        Ref::Array(a) => stack.push(Frame::new(a, &comma)),
                        Ref::String(s) => out.extend(s.code_units()),
                        Ref::Nullish(_) => {}
                        _ => out.extend(v.keep().to_string()),
                    }
                }
                None => {
                    stack.pop();
                }
            }
        }
        out.into_iter().to_string()
    }
}

/// An array being joined: what is left of it, whether nothing of it is written
/// yet, and the separator between its elements.
struct Frame<'a> {
    items: core::slice::Iter<'a, ViewAny<'a>>,
    first: bool,
    separator: &'a String,
}

impl<'a> Frame<'a> {
    fn new(array: &'a Array, separator: &'a String) -> Self {
        Frame {
            items: array.as_slice().iter(),
            first: true,
            separator,
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Array, Nullish, String, ToAny, ToArray};

    fn join(items: Vec<Any>, separator: &str) -> String {
        items.to_array().join(&String::from_utf8(separator))
    }

    #[test]
    fn joins_converted_elements() {
        let nested: Any = [2.0.to_any(), 3.0.to_any()].to_array().to_any();
        assert_eq!(
            join(
                vec![
                    1.0.to_any(),
                    Nullish::Null.to_any(),
                    Any::undefined(),
                    nested,
                    String::from_utf8("a").into()
                ],
                ";"
            ),
            String::from_utf8("1;;;2,3;a")
        );
        assert_eq!(join(vec![], ";"), String::from_utf8(""));
        assert_eq!(
            join(vec![1.0.to_any(), 2.0.to_any()], ""),
            String::from_utf8("12")
        );
    }

    /// An array nested far past the stack joins: a chain of single-element
    /// arrays around a string is that string, and `String(a)` agrees.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn joins_a_deeply_nested_array() {
        use crate::vm::test::deep::{DEPTH, leak, nested_arrays, small_stack};
        small_stack(|| {
            let a = nested_arrays(DEPTH, String::from_utf8("x").into());
            leak(a.clone());
            let array = Array::try_from(a.clone()).unwrap();
            assert_eq!(array.join(&String::from_utf8(",")), String::from_utf8("x"));
            assert_eq!(a.clone().to_string(), String::from_utf8("x"));
        });
    }

    /// Every level also holds a number, so the text is as long as the nesting
    /// is deep: `[0, [1, [2, …]]]` is `0,1,2,…`, each nested array joined by
    /// a comma whatever the separator of the outer one.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn joins_every_level_of_a_deep_array() {
        use crate::vm::test::deep::{DEPTH, leak, small_stack};
        small_stack(|| {
            let a = (0..DEPTH).rev().fold(Nullish::Null.to_any(), |inner, i| {
                [(i as f64).to_any(), inner].to_array().to_any()
            });
            leak(a.clone());
            let array = Array::try_from(a.clone()).unwrap();
            let joined: String = array.join(&String::from_utf8(";"));
            let text: std::string::String =
                char::decode_utf16(joined).map(|c| c.unwrap()).collect();
            // The outer separator joins only the top array's own two
            // elements; the innermost array ends in a `null`, the empty
            // string, after its number's comma.
            let nested: Vec<std::string::String> = (1..DEPTH).map(|i| i.to_string()).collect();
            assert_eq!(text, format!("0;{},", nested.join(",")));
        });
    }
}
