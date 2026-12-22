use crate::vm::{
    Any, Array, Function, Index, Ref, StaticCode, ToAny, VAny, Values, array::callback::callback,
    iterator_record::next_code_point, throw,
};

/// An implementation captured by the generated runtime's common member
/// wrappers. Each receives the array and callback as its first two arguments.
/// The wrappers own receiver checks, binding and observable function text.
fn body(code: StaticCode) -> Any {
    Function::static_function(code, 2, Array::default(), None).to_any()
}

/// The Rust implementation of the common array map body.
pub fn array_map_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.map(Any::view_argument(args, 1)).to_any()
    })
}

/// The Rust implementation of the common left-to-right reduction.
pub fn array_reduce_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.reduce(&callback(Any::view_argument(args, 1)), args.present(2))
    })
}

/// The Rust implementation of the common right-to-left reduction.
pub fn array_reduce_right_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.reduce_right(&callback(Any::view_argument(args, 1)), args.present(2))
    })
}

/// Evaluate all operands before the runtime lookup and keep their owners
/// alive through the call, even when an operand is a temporary closure.
pub fn call_try_fold(args: [VAny<'_>; 4], body: VAny<'_>) -> Any {
    body.call_args(Values::new(&args))
}

/// The stock runtime's `tryFold(step, complete, source, initial)` for
/// `for…of`. The step returns [done, value]. Only exhaustion calls complete.
pub fn try_fold_body() -> Any {
    Function::static_function(
        |_, args| {
            let step = Any::view_argument(args, 0);
            let initial = Any::view_argument(args, 3);
            // Hold the previous result until the next step has read its state.
            let mut previous: Option<Any> = None;
            fn state(pair: VAny<'_>) -> VAny<'_> {
                pair.dot(Index::Element(1))
            }
            let mut visit = |item: VAny<'_>| {
                let acc = previous.as_ref().map(Any::view).map_or(initial, state);
                let pair = step.call_args(Values::new(&[item, acc]));
                let done = pair.view().dot(Index::Element(0)).to_boolean();
                if done {
                    return Some(state(pair.view()).to_any());
                }
                previous = Some(pair);
                None
            };
            match Any::view_argument(args, 2).unpack_ref() {
                Ref::Array(a) => {
                    for item in Values::from(a).iter() {
                        if let Some(result) = visit(item) {
                            return result;
                        }
                    }
                }
                Ref::String(s) => {
                    let mut next = 0;
                    while let Some(item) = next_code_point(s, &mut next) {
                        if let Some(result) = visit(item.view()) {
                            return result;
                        }
                    }
                }
                _ => throw(crate::vm::error::not_iterable()),
            }
            let acc = previous.as_ref().map(Any::view).map_or(initial, state);
            Any::view_argument(args, 1).call_args(Values::new(&[acc]))
        },
        4,
        Array::default(),
        None,
    )
    .to_any()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vm::{
        ToArray, error,
        test::{assert_throws, function::throws},
        unstable::{string_any, string_any_utf16},
    };

    fn fold(step: Any, complete: Any, source: Any) -> Any {
        try_fold_body()
            .view()
            .call([step, complete, source, string_any("")].to_array().to_any())
    }

    #[test]
    fn exhaustion() {
        let append = Function::static_function(
            |_, args| {
                let text = Any::argument(args, 1)
                    + string_any("[")
                    + Any::argument(args, 0)
                    + string_any("]");
                [false.to_any(), text].to_array().to_any()
            },
            2,
            Array::default(),
            None,
        )
        .to_any();
        let finish = Function::static_function(
            |_, args| Any::argument(args, 0) + string_any("!"),
            1,
            Array::default(),
            None,
        )
        .to_any();
        let run = |source| fold(append.clone(), finish.clone(), source);
        assert_eq!(
            run([string_any("a"), string_any("b")].to_array().to_any()),
            string_any("[a][b]!")
        );
        assert_eq!(
            run(string_any_utf16(&[0xd83d, 0xde00, 0xd800])),
            string_any("[😀][") + string_any_utf16(&[0xd800]) + string_any("]!")
        );
        assert_eq!(run(Array::default().to_any()), string_any("!"));
    }

    #[test]
    fn early_exit_and_errors() {
        let stop = Function::static_function(
            |_, args| [true.to_any(), Any::argument(args, 0)].to_array().to_any(),
            2,
            Array::default(),
            None,
        )
        .to_any();
        let fail = || throws(string_any("failed"));
        assert_eq!(fold(stop, fail(), string_any("😀a")), string_any("😀"));
        assert_throws(
            || fold(fail(), fail(), true.to_any()),
            error::not_iterable(),
        );
        assert_throws(
            || fold(fail(), fail(), string_any("a")),
            string_any("failed"),
        );
        assert_throws(
            || fold(fail(), fail(), string_any("")),
            string_any("failed"),
        );
    }
}
