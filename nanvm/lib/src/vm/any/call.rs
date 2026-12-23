use crate::vm::{Any, Array, ToArray, Values, ViewAny};

/// A call reads its callee and its arguments, and leaves them with the caller.
impl ViewAny<'_> {
    /// Call with the arguments seen where the caller holds them. A callee
    /// that is no function throws.
    pub fn call_args(self, args: Values<'_>) -> Any {
        match self.try_function() {
            Some(f) => f.call_args(args),
            None => crate::vm::throw(crate::vm::error::unexpected_type()),
        }
    }

    /// The EDAG's `()` (`['()', callee, args]`): `callee(...args)`, the
    /// second operand spread. Both operands are values, as every EDAG
    /// operand is: the callee a function and the arguments an array, and
    /// either being anything else throws — the `TypeError` JavaScript throws
    /// for calling what is not a function, or for spreading what is not
    /// iterable — through the conversions `TryFrom<Any>` already makes.
    /// Returns the value that [`Function::call`] produces or throws.
    pub fn call(self, args: Any) -> Any {
        match self.try_function() {
            Some(f) => f.call(Array::try_from(args).unwrap_or_else(|e| crate::vm::throw(e))),
            None => crate::vm::throw(crate::vm::error::unexpected_type()),
        }
    }
}

impl Any {
    /// A fixed argument the function keeps: stored, captured or returned.
    pub fn argument(args: Values<'_>, index: usize) -> Self {
        Self::view_argument(args, index).to_any()
    }

    /// A rest binding owns a fresh array, including when the tail is empty.
    pub fn rest(args: Values<'_>, start: usize) -> Array {
        ToArray::to_array(args.skip(start).map(ViewAny::to_any))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::identity;
    use crate::vm::{
        Any, Array, Function, Nullish, StaticAny, StaticArray, ToAny, ToArray, Values, error,
        unstable::f64_any,
    };

    #[test]
    fn missing_slots_and_escaping_rest() {
        let source = [1.0.to_any(), 2.0.to_any()].to_array();
        let slots = Values::from(&source);
        assert_eq!(Any::argument(slots, 2), Any::undefined());
        assert!(Any::rest(slots, 3).into_iter().next().is_none());
        let rest = Any::rest(slots, 0);
        assert_ne!(rest, source);
        drop(source);
        assert_eq!(
            rest.into_iter().collect::<Vec<_>>(),
            [1.0.to_any(), 2.0.to_any()]
        );
    }

    /// Slots lend the value they read, wherever it is held.
    #[test]
    fn slots_lend_what_they_read() {
        static ITEMS: StaticArray<2> =
            StaticArray::new([StaticAny::number(1.0), StaticAny::number(2.0)]);
        let [a, b] = [1.0.to_any(), 2.0.to_any()];
        let owned = [a.clone(), b.clone()].to_array();
        let fixed = Array::from_static(&ITEMS);
        let items = [a.clone(), b.clone()];
        let views = [a.view(), b.view()];
        for slots in [
            Values::from(&items),
            Values::new(&views),
            Values::from(&owned),
            Values::from(&fixed),
        ] {
            assert_eq!(*slots.view(0), a);
            assert_eq!(*Any::view_argument(slots, 1), b);
            assert_eq!(*Any::view_argument(slots, 2), Any::undefined());
            assert_eq!(slots.item(1), b.view());
        }
        assert_eq!(*owned.item(1), b);
    }

    #[test]
    fn compiled_slots_read_a_constant_array() {
        static ITEMS: StaticArray<3> = StaticArray::new([
            StaticAny::number(1.0),
            StaticAny::number(2.0),
            StaticAny::number(3.0),
        ]);
        let source = Array::from_static(&ITEMS);
        let f = Function::static_function(
            |this, args| {
                assert_eq!(args.len(), 3);
                assert!(!this.frame().is_empty());
                assert!(args.get(usize::MAX).is_none());
                assert_eq!(*this.frame().item(0), 1.0.to_any());
                Any::rest(args, 2).to_any()
            },
            0,
            source.clone(),
            None,
        );
        let rest = Array::try_from(f.call(source)).unwrap();
        assert_eq!(rest.into_iter().collect::<Vec<_>>(), [3.0.to_any()]);
    }

    /// A call forwarded with the slots it was given passes those arguments.
    #[test]
    fn forwarding_passes_the_arguments() {
        static ITEMS: StaticArray<1> = StaticArray::new([StaticAny::boolean(true)]);
        let forward = Function::static_function(
            |this, args| this.frame().view(0).call_args(args),
            0,
            [identity()].to_array(),
            None,
        );
        for source in [Array::from_static(&ITEMS), [true.to_any()].to_array()] {
            let passed = Array::try_from(forward.call(source.clone())).unwrap();
            assert_eq!(passed.as_slice(), source.as_slice());
        }
    }

    #[test]
    fn a_callee_can_keep_arguments_it_was_shown() {
        let result = {
            let value = 7.0.to_any();
            identity()
                .view()
                .call_args(Values::new(&[value.view(), value.view()]))
        };
        let items: Vec<_> = Array::try_from(result).unwrap().into_iter().collect();
        assert_eq!(items, [7.0.to_any(), 7.0.to_any()]);
    }

    #[test]
    fn calls_with_the_arguments() {
        let args = [
            f64_any(0x3ff0_0000_0000_0000),
            f64_any(0x4000_0000_0000_0000),
        ];
        let answer = identity().view().call(args.clone().to_array().to_any());
        assert_eq!(
            Array::try_from(answer).unwrap().as_slice(),
            crate::vm::ViewAny::slice(&args)
        );
    }

    /// The code receives the function value it is the code of: answered as
    /// a value, it is the very function that was called.
    #[test]
    fn code_receives_itself() {
        let f: Any =
            Function::static_function(|self_, _| self_.keep().to_any(), 0, [].to_array(), None)
                .to_any();
        assert_eq!(f.clone().view().call([].to_array().to_any()), f);
    }

    #[test]
    fn a_non_function_callee_throws() {
        let callee: Any = f64_any(0x3ff0_0000_0000_0000);
        crate::vm::test::assert_throws(
            || callee.view().call([].to_array().to_any()),
            error::unexpected_type(),
        );
    }

    #[test]
    fn non_array_arguments_throw() {
        crate::vm::test::assert_throws(
            || identity().view().call(Nullish::Null.to_any()),
            error::unexpected_type(),
        );
    }
}
