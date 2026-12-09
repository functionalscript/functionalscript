use super::Array;
use crate::{common::sized_index::SizedIndex, vm::ToArray};

impl Array {
    /// The arguments from the `i`-th on, as a rest parameter of a call
    /// whose arguments this array holds reads them: the array itself for
    /// `i == 0`, since nothing is skipped, and a new array of the items
    /// from `i` otherwise — empty when `i` is past the end.
    ///
    /// The array is the call's own: a call step builds it from the
    /// argument list, a spread iterated, so no program holds it but the
    /// callee, and answering it as the rest shares nothing a program can
    /// see (`fjs/edag/README.md`, "An engine may form the arguments the
    /// way the callee reads them"). A host calling [`Any::call`](crate::vm::Any::call) with an
    /// array it keeps is handing the callee that array, and reads it back
    /// as the rest.
    pub fn rest(&self, i: u32) -> Array {
        if i == 0 {
            return self.clone();
        }
        (i..self.length().max(i)).map(|k| self.item(k)).to_array()
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray};

    /// From `0`, the arguments themselves, the one array; from `i`, a new
    /// array of the items from `i`; from the end or past it, no items.
    #[test]
    fn rest() {
        let args = [
            1.0.to_any(),
            2.0.to_any(),
            crate::vm::String::from_utf8("s").into(),
        ]
        .to_array();
        let items = |a: Array| a.into_iter().collect::<Vec<_>>();
        assert_eq!(args.rest(0), args);
        assert_ne!(args.rest(1), args);
        assert_eq!(
            items(args.rest(1)),
            vec![2.0.to_any(), crate::vm::String::from_utf8("s").into()]
        );
        assert_eq!(
            items(args.rest(2)),
            vec![crate::vm::String::from_utf8("s").into()]
        );
        assert_eq!(items(args.rest(3)), vec![]);
        assert_eq!(items(args.rest(9)), vec![]);
        assert_eq!(items(Array::default().rest(0)), vec![]);
        let _: Any = args.rest(1).to_any();
    }
}
