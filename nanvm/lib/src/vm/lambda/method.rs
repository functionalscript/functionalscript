use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, Array, Function, IVm, Number, String, ToAny, Unpacked, array::callback::callback,
        error,
    },
};

/// A built-in member function: the receiver and the arguments, already the
/// `Array` a call spreads — `Member::call` converts them before any
/// built-in runs, throwing for a non-array as `Any::call` does — answering
/// the value or the throw. The receiver is of the type whose table
/// [`method`] found the function in, so an adapter's `T::try_from(receiver)?`
/// cannot throw.
pub(crate) type Method<A> = fn(Any<A>, Array<A>) -> Result<Any<A>, Any<A>>;

/// The built-in member function a key names on the receiver's type, for
/// the receiver a call step has found no own property on. The names a
/// module may call are `allowedCalls` in `fjs/js/prototype`, and which of
/// them this table answers, type by type, is
/// `nanvm/lib/todo/member-functions.md`; a name the table lacks is `None`,
/// and the call throws as JavaScript throws on a type without the method.
///
/// `toString` needs no receiver type: every type has it. Every other name
/// is the receiver type's own table, one function per type below.
pub(crate) fn method<A: IVm>(receiver: &Any<A>, key: &Any<A>) -> Option<Method<A>> {
    if key.is_str("toString") {
        return Some(to_string);
    }
    match Unpacked::from(receiver.clone()) {
        Unpacked::Array(_) => lookup(array(), key),
        Unpacked::String(_) => lookup(super::string::string(), key),
        Unpacked::Number(_) => lookup(super::number::number(), key),
        _ => None,
    }
}

/// Explicit native calls also admit the three array operations supplied by
/// the default runtime. Ordinary calls obtain them from the supplied runtime.
pub(super) fn native_method<A: IVm>(receiver: &Any<A>, key: &Any<A>) -> Option<Method<A>> {
    method(receiver, key).or_else(|| {
        receiver.with_unpacked(|value| match value {
            Unpacked::Array(_) => lookup(
                [
                    ("map", array_map),
                    ("reduce", array_reduce),
                    ("reduceRight", array_reduce_right),
                ],
                key,
            ),
            _ => None,
        })
    })
}

/// The entry of `table` whose name is `key`.
fn lookup<A: IVm, const N: usize>(
    table: [(&str, Method<A>); N],
    key: &Any<A>,
) -> Option<Method<A>> {
    table
        .into_iter()
        .find(|(name, _)| key.is_str(name))
        .map(|(_, m)| m)
}

/// `Array.prototype`'s.
fn array<A: IVm>() -> [(&'static str, Method<A>); 19] {
    [
        ("at", array_at),
        ("every", array_every),
        ("filter", array_filter),
        ("find", array_find),
        ("findIndex", array_find_index),
        ("findLast", array_find_last),
        ("findLastIndex", array_find_last_index),
        ("flat", array_flat),
        ("flatMap", array_flat_map),
        ("includes", array_includes),
        ("indexOf", array_index_of),
        ("join", array_join),
        ("lastIndexOf", array_last_index_of),
        ("slice", array_slice),
        ("some", array_some),
        ("toReversed", array_to_reversed),
        ("toSorted", array_to_sorted),
        ("toSpliced", array_to_spliced),
        ("with", array_with),
    ]
}

/// A search's position as JavaScript answers it: the index, or `-1`.
pub(super) fn index_or_minus_one<A: IVm>(found: Option<u32>) -> Any<A> {
    Number::from(found.map_or(-1.0, f64::from)).to_any()
}

/// `Ok(x?.to_any())`, the last step of an adapter whose typed method
/// answers a value the VM converts: `s.slice(…).to_any_result()`. It
/// converts through `Unpacked`, as `Any::from` does, so it asks of the
/// value only that it is one of `Unpacked`'s variants.
pub(super) trait ToAnyResult<A: IVm> {
    fn to_any_result(self) -> Result<Any<A>, Any<A>>;
}

impl<A: IVm, T> ToAnyResult<A> for Result<T, Any<A>>
where
    Unpacked<A>: From<T>,
{
    fn to_any_result(self) -> Result<Any<A>, Any<A>> {
        self.map(|value| Any::from(Unpacked::from(value)))
    }
}

/// `toString()`: a dispatch to `Any::to_string`, the `String(x)` conversion,
/// which answers what the method answers for a number, a boolean, a
/// bigint, a string, an object and an array — except that a number and a
/// bigint read a radix (`vm/number/format.rs`, `vm/bigint/radix.rs`). A
/// function answers its text, and one without text is refused, as the
/// conversion refuses it. Every other type's `toString` ignores its
/// arguments, as JavaScript's does.
fn to_string<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let radix = match Unpacked::from(receiver.clone()) {
        Unpacked::Number(_) | Unpacked::BigInt(_) => radix(args.argument(0))?,
        _ => 10,
    };
    if radix == 10 {
        return receiver.to_string().map(|s| s.to_any());
    }
    match Unpacked::from(receiver) {
        Unpacked::Number(n) => Ok(n.to_radix_string(radix)?.to_any()),
        Unpacked::BigInt(b) => Ok(String::<A>::from(b.to_radix_string(radix).as_str()).to_any()),
        _ => unreachable!("only a number or a bigint reads a radix"),
    }
}

/// A `toString` radix: `10` when `undefined`, else `ToIntegerOrInfinity`
/// of it, which must be `2` to `36` or is the `RangeError` JavaScript
/// throws — checked before the number is looked at, so `NaN.toString(1)`
/// throws too.
fn radix<A: IVm>(radix: Any<A>) -> Result<u32, Any<A>> {
    let Some(radix) = radix.defined() else {
        return Ok(10);
    };
    let r = radix.to_integer_or_infinity()?;
    if !(2.0..=36.0).contains(&r) {
        return Err(error::argument_out_of_range("toString", 2, 36));
    }
    Ok(r as u32)
}

/// `Array.prototype.at`, `vm/array/at.rs`.
fn array_at<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?.at(args.argument(0))
}

/// `Array.prototype.includes`, `vm/array/includes.rs`.
fn array_includes<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?
        .includes(&args.argument(0), args.argument(1))
        .to_any_result()
}

/// `Array.prototype.indexOf`, `vm/array/index_of.rs`.
fn array_index_of<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let found = Array::try_from(receiver)?.index_of(&args.argument(0), args.argument(1))?;
    Ok(index_or_minus_one(found))
}

/// `Array.prototype.slice`, `vm/array/slice.rs`.
fn array_slice<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?
        .slice(args.argument(0), args.argument(1))
        .to_any_result()
}

/// `Array.prototype.toReversed`, `vm/array/to_reversed.rs`.
fn array_to_reversed<A: IVm>(receiver: Any<A>, _: Array<A>) -> Result<Any<A>, Any<A>> {
    Ok(Array::try_from(receiver)?.to_reversed().to_any())
}

/// `Array.prototype.toSpliced`, `vm/array/to_spliced.rs`: whether `start`
/// and `skip` were passed decides how many elements go, so both are read
/// as present or not.
fn array_to_spliced<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?
        .to_spliced(args.present(0), args.present(1), args.rest(2))
        .to_any_result()
}

/// `Array.prototype.with`, `vm/array/with.rs`.
fn array_with<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?
        .with(args.argument(0), args.argument(1))
        .to_any_result()
}

/// The receiver and the callback of an iteration or a fold, the callback
/// checked before anything is visited (`vm/array/callback.rs`). A second
/// argument, `thisArg`, is never read: no function here reads `this`.
fn with_callback<A: IVm>(
    receiver: Any<A>,
    args: &Array<A>,
) -> Result<(Array<A>, Function<A>), Any<A>> {
    Ok((Array::try_from(receiver)?, callback(args.argument(0))?))
}

/// `Array.prototype.every`, `vm/array/every.rs`.
fn array_every<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.every(&f).to_any_result()
}

/// `Array.prototype.some`, `vm/array/some.rs`.
fn array_some<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.some(&f).to_any_result()
}

/// `Array.prototype.find`, `vm/array/find.rs`.
fn array_find<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.find(&f)
}

/// `Array.prototype.findLast`, `vm/array/find.rs`.
fn array_find_last<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.find_last(&f)
}

/// `Array.prototype.findIndex`, `vm/array/find_index.rs`.
fn array_find_index<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    Ok(index_or_minus_one(a.find_index(&f)?))
}

/// `Array.prototype.findLastIndex`, `vm/array/find_last_index.rs`.
fn array_find_last_index<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    Ok(index_or_minus_one(a.find_last_index(&f)?))
}

/// `Array.prototype.filter`, `vm/array/filter.rs`.
fn array_filter<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.filter(&f).to_any_result()
}

/// The callback check uses the diagnostic of the shared `map` body,
/// including when the receiver is empty.
fn array_map<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    Array::try_from(receiver)?
        .map(args.argument(0))
        .to_any_result()
}

/// `Array.prototype.reduce`, `vm/array/reduce.rs`: the initial value read
/// only when passed, since `[].reduce(f)` throws where
/// `[].reduce(f, undefined)` answers `undefined`.
fn array_reduce<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.reduce(&f, args.present(1))
}

/// `Array.prototype.reduceRight`, `vm/array/reduce.rs`.
fn array_reduce_right<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.reduce_right(&f, args.present(1))
}

/// `Array.prototype.flat`, `vm/array/flat.rs`: the depth `1` when absent or
/// `undefined`, and otherwise `ToIntegerOrInfinity` of it, a bigint's throw
/// included.
fn array_flat<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let a = Array::try_from(receiver)?;
    let depth = args
        .argument(0)
        .defined()
        .map_or(Ok(1.0), Any::to_integer_or_infinity)?;
    a.flat(depth).to_any_result()
}

/// `Array.prototype.flatMap`, `vm/array/flat.rs`.
fn array_flat_map<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let (a, f) = with_callback(receiver, &args)?;
    a.flat_map(&f).to_any_result()
}

/// `Array.prototype.toSorted`, `vm/array/to_sorted.rs`: the comparator
/// `undefined`, passed or not, or a function, and anything else — `null`
/// included — the `TypeError` JavaScript throws before any element is read.
fn array_to_sorted<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let compare = args
        .argument(0)
        .defined()
        .map(|c| match Unpacked::from(c) {
            Unpacked::Function(f) => Ok(f),
            _ => Err(error::invalid_comparison_function()),
        })
        .transpose()?;
    Array::try_from(receiver)?
        .to_sorted(compare)
        .to_any_result()
}

/// `Array.prototype.join`, `vm/array/join.rs`: the separator `","` when
/// absent or `undefined`, and otherwise `ToString` of it, so `null` joins
/// with `"null"`.
fn array_join<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let a = Array::try_from(receiver)?;
    let separator = match args.argument(0).defined() {
        None => ",".into(),
        // Fewer than two elements never place the separator, so it is
        // converted for its throws alone.
        Some(separator) if a.length() < 2 => {
            separator.to_string_unused()?;
            "".into()
        }
        // The shared conversion calls an object's own `toString`, answers
        // a function's text, and refuses a function without one.
        Some(separator) => separator.to_string()?,
    };
    a.join(separator).to_any_result()
}

/// `Array.prototype.lastIndexOf`, `vm/array/last_index_of.rs`: the one of
/// the three whose position is read only when passed.
fn array_last_index_of<A: IVm>(receiver: Any<A>, args: Array<A>) -> Result<Any<A>, Any<A>> {
    let found = Array::try_from(receiver)?.last_index_of(&args.argument(0), args.present(1))?;
    Ok(index_or_minus_one(found))
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::{identity, no_args, returns, rt, throws};
    use crate::{
        common::sized_index::SizedIndex,
        naive::Naive,
        vm::{Any, Array, BigInt, Function, IVm, Nullish, ToAny, ToArray, ToObject, error},
    };

    type A = Naive;

    fn to_string_with(receiver: Any<A>, radix: Any<A>) -> Result<Any<A>, Any<A>> {
        receiver
            .dot("toString".into())
            .end_call(&rt(), || Ok([radix].to_array().to_any()))
    }

    /// A radix on a number or a bigint: the default reads as radix ten, any
    /// other throws until radixes land, rather than answer in radix ten
    /// (`member-functions.md`). Other types ignore the argument.
    #[test]
    fn to_string_radix() {
        let n = |v: f64| v.to_any();
        let b = || BigInt::<A>::from(-255i64).to_any();
        let out_of_range = Err(error::argument_out_of_range("toString", 2, 36));
        assert_eq!(to_string_with(n(255.0), 10.0.to_any()), Ok("255".into()));
        assert_eq!(to_string_with(n(255.0), Any::undefined()), Ok("255".into()));
        assert_eq!(to_string_with(n(255.0), 16.0.to_any()), Ok("ff".into()));
        assert_eq!(to_string_with(n(255.0), 16.9.to_any()), Ok("ff".into()));
        assert_eq!(to_string_with(n(255.0), "2".into()), Ok("11111111".into()));
        assert_eq!(to_string_with(n(255.0), 1.0.to_any()), out_of_range);
        assert_eq!(to_string_with(n(f64::NAN), 37.0.to_any()), out_of_range);
        assert!(to_string_with(n(0.5), 2.0.to_any()).is_err());
        assert_eq!(to_string_with(b(), 36.0.to_any()), Ok("-73".into()));
        assert_eq!(to_string_with(b(), 10.0.to_any()), Ok("-255".into()));
        assert_eq!(to_string(b()), Ok("-255".into()));
        assert_eq!(
            to_string_with([1.0.to_any()].to_array().to_any(), 1.0.to_any()),
            Ok("1".into())
        );
        assert_eq!(
            to_string_with(true.to_any(), 16.0.to_any()),
            Ok("true".into())
        );
    }

    fn to_string(receiver: Any<A>) -> Result<Any<A>, Any<A>> {
        receiver.dot("toString".into()).end_call(&rt(), no_args)
    }

    /// `toString()` on every type answers what `String(x)` answers.
    #[test]
    fn to_string_on_every_type() {
        assert_eq!(to_string(1.5.to_any()), Ok("1.5".into()));
        assert_eq!(to_string(true.to_any()), Ok("true".into()));
        assert_eq!(to_string("ab".into()), Ok("ab".into()));
        assert_eq!(
            to_string([].to_object().to_any()),
            Ok("[object Object]".into())
        );
        assert_eq!(
            to_string([1.0.to_any(), "b".into()].to_array().to_any()),
            Ok("1,b".into())
        );
        let f: Any<A> = returns(1.0.to_any());
        // refused: a function without text
        assert_eq!(to_string(f), Err(error::function_text()));
    }

    /// `join` converts its separator and its elements through the shared
    /// conversion: a separator's own `toString` is called, and a function
    /// element is refused, not joined as `"function"`.
    #[test]
    fn join_converts_through_the_shared_conversion() {
        // With fewer than two elements a function separator is never read:
        // `[].join(f)` is `""` and `[1].join(f)` is `"1"`, as in JavaScript.
        // A separator's own `toString` is still called, for its throws.
        let g = || returns(1.0.to_any());
        let joined = |a: Any<A>| {
            a.dot("join".into())
                .end_call(&rt(), || Ok([g()].to_array().to_any()))
        };
        assert_eq!(joined([].to_array().to_any()), Ok("".into()));
        assert_eq!(joined([1.0.to_any()].to_array().to_any()), Ok("1".into()));
        // An array separator converts through its elements, so a function
        // inside it, however deep, is skipped too.
        let join_with = |separator: Any<A>| {
            let empty: Any<A> = [].to_array().to_any();
            empty
                .dot("join".into())
                .end_call(&rt(), move || Ok([separator.clone()].to_array().to_any()))
        };
        assert_eq!(join_with([g()].to_array().to_any()), Ok("".into()));
        assert_eq!(
            join_with([[g()].to_array().to_any()].to_array().to_any()),
            Ok("".into())
        );
        let own_inside: Any<A> = [[("toString".into(), g())].to_object().to_any()]
            .to_array()
            .to_any();
        // An element's own `toString` is still called, for its throws.
        assert_eq!(join_with(own_inside), Ok("".into()));
        let boom = throws("boom".into());
        let throwing_inside: Any<A> = [[("toString".into(), boom)].to_object().to_any()]
            .to_array()
            .to_any();
        assert_eq!(join_with(throwing_inside), Err("boom".into()));
        let own: Any<A> = [("toString".into(), g())].to_object().to_any();
        let empty: Any<A> = [].to_array().to_any();
        assert_eq!(
            empty
                .dot("join".into())
                .end_call(&rt(), || Ok([own].to_array().to_any())),
            Ok("".into())
        );
        let f = || returns(1.0.to_any());
        let join = |a: Any<A>, separator: Any<A>| {
            a.dot("join".into())
                .end_call(&rt(), || Ok([separator].to_array().to_any()))
        };
        let separator: Any<A> = [("toString".into(), f())].to_object().to_any();
        let pair = || [0.0.to_any(), 2.0.to_any()].to_array().to_any();
        assert_eq!(join(pair(), separator), Ok("012".into()));
        assert_eq!(
            join([f()].to_array().to_any(), ",".into()),
            Err(error::function_text())
        );
    }

    /// A position that is an object with its own `valueOf` calls it:
    /// `[0, 1].slice({ valueOf: () => 1 })` is `[1]`.
    #[test]
    fn slice_calls_an_own_value_of() {
        let f: Any<A> = returns(1.0.to_any());
        let start: Any<A> = [("valueOf".into(), f)].to_object().to_any();
        let a: Any<A> = [0.0.to_any(), 1.0.to_any()].to_array().to_any();
        let sliced = a
            .dot("slice".into())
            .end_call(&rt(), || Ok([start].to_array().to_any()));
        assert_eq!(sliced.and_then(to_string), Ok("1".into()));
    }

    /// Through a region as well: `a?.toString()`, `(a?.toString)()`, and
    /// `a?.b.toString()` reading then calling.
    #[test]
    fn to_string_in_a_region() {
        let arr: Any<A> = [1.0.to_any(), 2.0.to_any()].to_array().to_any();
        assert_eq!(
            arr.clone()
                .option_dot(|| Ok("toString".into()))
                .call(&rt(), no_args)
                .end(),
            Ok("1,2".into())
        );
        assert_eq!(
            arr.clone()
                .option_dot(|| Ok("toString".into()))
                .end_call(&rt(), no_args),
            Ok("1,2".into())
        );
        let o: Any<A> = [("b".into(), arr)].to_object().to_any();
        assert_eq!(
            o.option_dot(|| Ok("b".into()))
                .dot(|| Ok("toString".into()))
                .call(&rt(), no_args)
                .end(),
            Ok("1,2".into())
        );
    }

    /// `at` on an array, through a call: the index converted, the end
    /// counted from, out of range `undefined`, and a missing argument
    /// element `0`.
    #[test]
    fn array_at() {
        let arr: Any<A> = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
            .to_array()
            .to_any();
        let at = |index: Any<A>| {
            arr.clone()
                .dot("at".into())
                .end_call(&rt(), || Ok([index].to_array().to_any()))
        };
        assert_eq!(at(0.0.to_any()), Ok(1.0.to_any()));
        assert_eq!(at((-1.0f64).to_any()), Ok(3.0.to_any()));
        assert_eq!(at("1".into()), Ok(2.0.to_any()));
        assert_eq!(at(3.0.to_any()), Ok(Any::undefined()));
        assert_eq!(
            arr.dot("at".into()).end_call(&rt(), no_args),
            Ok(1.0.to_any())
        );
    }

    #[test]
    fn array_reductions_through_stock_and_explicit_native_calls() {
        let runtime = rt();
        let empty = Array::<A>::default().to_any();
        let three = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
            .to_array()
            .to_any();
        let subtract = A::static_function(
            |_, args| Any::argument(args, 0) - Any::argument(args, 1),
            2,
            [].to_array(),
            None,
        )
        .to_any();
        for (name, unseeded, first_index) in [("reduce", -4.0, 0), ("reduceRight", 0.0, 2)] {
            let check = |receiver: &Any<A>, args: Array<A>, expected: Result<Any<A>, Any<A>>| {
                assert_eq!(
                    receiver
                        .clone()
                        .dot(name.into())
                        .end_call(&runtime, || Ok(args.clone().to_any())),
                    expected
                );
                assert_eq!(
                    receiver
                        .clone()
                        .dot(name.into())
                        .end_call_native(|| Ok(args.to_any())),
                    expected
                );
            };
            check(&three, [subtract.clone()].to_array(), Ok(unseeded.to_any()));
            check(
                &three,
                [subtract.clone(), 10.0.to_any()].to_array(),
                Ok(4.0.to_any()),
            );
            check(
                &empty,
                [subtract.clone(), Any::undefined()].to_array(),
                Ok(Any::undefined()),
            );
            check(
                &empty,
                [subtract.clone()].to_array(),
                Err(error::reduce_of_empty_array()),
            );
            check(
                &empty,
                [Any::undefined()].to_array(),
                Err(error::unexpected_type()),
            );
            let seed = [].to_object().to_any::<A>();
            let first_arguments = [
                seed.clone(),
                f64::from(first_index + 1).to_any(),
                f64::from(first_index).to_any(),
                three.clone(),
            ]
            .to_array();
            let fail = A::static_function(
                |this, args| {
                    assert_eq!(args.len(), 4);
                    for (actual, expected) in args.iter().zip(A::frame(this).iter()) {
                        assert_eq!(actual, expected);
                    }
                    Err(Any::argument(args, 0))
                },
                4,
                first_arguments,
                None,
            );
            check(&three, [fail.to_any(), seed.clone()].to_array(), Err(seed));
        }
    }

    /// The explicit native map and the stock runtime give the callback the
    /// same arguments, preserve its first throw, and allocate a fresh array.
    #[test]
    fn array_map_through_stock_and_explicit_native_calls() {
        let runtime = rt();
        let values: Array<A> = [[].to_object().to_any(), [].to_object().to_any()].to_array();
        let receiver = values.clone().to_any();
        let empty = [].to_array().to_any();
        let key: Any<A> = "map".into();
        assert!(super::method::<A>(&receiver, &key).is_none());
        assert!(
            receiver
                .clone()
                .dot(key.clone())
                .end_call(&Any::undefined(), || Ok([identity()].to_array().to_any()))
                .is_err()
        );
        for native in [false, true] {
            let map = |array: &Any<A>, args: Array<A>| {
                let member = array.clone().dot(key.clone());
                let args = || Ok(args.to_any());
                if native {
                    member.end_call_native(args)
                } else {
                    member.end_call(&runtime, args)
                }
            };
            let mapped = map(&receiver, [identity(), "thisArg".into()].to_array()).unwrap();
            assert_ne!(mapped, receiver);
            let mapped = Array::try_from(mapped).unwrap();
            assert_eq!(mapped.length(), 2);
            for index in 0..2 {
                let args = Array::try_from(mapped[index].clone()).unwrap();
                assert_eq!(args.length(), 3);
                assert_eq!(args[0], values[index]);
                assert_eq!(args[1], f64::from(index).to_any());
                assert_eq!(args[2], receiver);
            }
            let mapped_empty = map(&empty, [identity()].to_array()).unwrap();
            assert_ne!(mapped_empty, empty);
            assert_eq!(Array::try_from(mapped_empty).unwrap().length(), 0);
            assert_eq!(
                map(&empty, [].to_array()),
                Err("Array.prototype.map: not a function".into())
            );
            let throw_element = A::static_function(
                |_, args| Err(Any::argument(args, 0)),
                1,
                [].to_array(),
                None,
            );
            assert_eq!(
                map(&receiver, [throw_element.to_any()].to_array()),
                Err(values[0].clone())
            );
        }
    }

    #[test]
    fn own_array_method_names_shadow_ordinary_and_explicit_native_calls() {
        let marker = [].to_object().to_any::<A>();
        let throwing_runtime = [("dot".into(), throws("lookup".into()))]
            .to_object()
            .to_any();
        for name in ["map", "reduce", "reduceRight"] {
            let object = [(name.into(), returns(marker.clone()))]
                .to_object()
                .to_any();
            assert_eq!(
                object
                    .clone()
                    .dot(name.into())
                    .end_call(&throwing_runtime, no_args),
                Ok(marker.clone())
            );
            assert_eq!(
                object.dot(name.into()).end_call_native(no_args),
                Ok(marker.clone())
            );
        }
    }

    /// Array and string concatenation have no native fallback. The common
    /// body spreads arrays once, retains their elements and converts string
    /// arguments through the ordinary String operation.
    #[test]
    fn concat_uses_the_common_runtime() {
        let child: Any<A> = [].to_object().to_any();
        let values: Array<A> = [child.clone(), 1.0.to_any()].to_array();
        let receiver = values.clone().to_any();
        let key: Any<A> = "concat".into();
        for value in [receiver.clone(), "x".into()] {
            assert!(super::method::<A>(&value, &key).is_none());
            assert!(
                value
                    .dot(key.clone())
                    .end_call(&Any::undefined(), no_args)
                    .is_err()
            );
        }
        let copied = receiver
            .clone()
            .dot(key.clone())
            .end_call(&rt(), no_args)
            .unwrap();
        assert_ne!(copied, receiver);
        assert_eq!(Array::try_from(copied).unwrap()[0], child);
        let nested = [3.0.to_any()].to_array().to_any();
        let joined = receiver
            .dot(key.clone())
            .end_call(&rt(), || {
                Ok([
                    [2.0.to_any(), nested.clone()].to_array().to_any(),
                    child.clone(),
                    Any::undefined(),
                ]
                .to_array()
                .to_any())
            })
            .unwrap();
        let joined = Array::try_from(joined).unwrap();
        assert_eq!(joined.length(), 6);
        assert_eq!(joined[0], child);
        assert_eq!(joined[2], 2.0.to_any());
        assert_eq!(joined[3], nested);
        assert_eq!(joined[4], child);
        assert_eq!(joined[5], Any::undefined());

        let text: Any<A> = "x".into();
        assert_eq!(
            text.clone().dot(key.clone()).end_call(&rt(), no_args),
            Ok(text.clone())
        );
        assert_eq!(
            text.dot(key).end_call(&rt(), || {
                Ok([1.0.to_any(), Nullish::Null.to_any(), Any::undefined()]
                    .to_array()
                    .to_any())
            }),
            Ok("x1nullundefined".into())
        );
    }

    /// A receiver of each type the completeness table names.
    fn receiver(type_: &str) -> Any<A> {
        match type_ {
            "Object" => [].to_object().to_any(),
            "Array" => [].to_array().to_any(),
            "String" => "".into(),
            "Number" => 0.0.to_any(),
            "Boolean" => true.to_any(),
            "BigInt" => BigInt::<A>::from(0i64).to_any(),
            "Function" => returns(1.0.to_any()),
            _ => panic!("no receiver of type {type_}"),
        }
    }

    /// The table and the runtime match `allowedCalls` and `prohibitedCalls`,
    /// both ways: every answered pair has an entry, native or the runtime's
    /// body, no pending pair has one yet, so landing a built-in fails here
    /// until its pair leaves the pending list in `fjs/nanvm/methods`, and
    /// no prohibited pair has one ever. The four lists probe prototype
    /// names, so the reverse direction walks every native table and asserts
    /// each of its bindings is an answered pair of its type: an entry under
    /// a name that is none, a typo, has no list to fail on and would answer
    /// a call JavaScript throws on.
    #[test]
    fn completeness() {
        use super::super::methods_table::{ABSENT, ANSWERED, PENDING, PROHIBITED};
        let answered = |type_: &str, name: &str| ANSWERED.contains(&(type_, name));
        let bound = |type_: &str, table: &[(&str, super::Method<A>)]| {
            for (name, _) in table {
                assert!(
                    answered(type_, name),
                    "({type_:?}, {name:?}) is bound natively but not answered"
                );
            }
        };
        bound("Array", &super::array::<A>());
        bound("String", &super::super::string::string::<A>());
        bound("Number", &super::super::number::number::<A>());
        let dot = rt().dot("dot".into()).end().unwrap();
        let has = |(type_, name): &(&str, &str)| {
            let r = receiver(type_);
            let key: Any<A> = (*name).into();
            super::method::<A>(&r, &key).is_some()
                || !dot
                    .clone()
                    .call([r, key].to_array().to_any())
                    .unwrap()
                    .is_nullish()
        };
        for pair in ANSWERED {
            assert!(has(pair), "{pair:?} is answered but has no entry");
        }
        for pair in PENDING {
            assert!(
                !has(pair),
                "{pair:?} has an entry: remove it from the pending list"
            );
        }
        for pair in PROHIBITED {
            assert!(!has(pair), "{pair:?} is prohibited but has an entry");
        }
        for pair in ABSENT {
            assert!(
                !has(pair),
                "{pair:?} is no member function of the type but has an entry"
            );
        }
    }

    /// Every static path the parser admits is a function of the runtime
    /// value, a body or the native, `Object.entries`: a compiled read
    /// finds it through `static_read`, which this checks for the admitted
    /// paths.
    #[test]
    fn static_completeness() {
        use super::super::methods_table::STATICS;
        let rt = crate::vm::runtime().unwrap();
        for path in STATICS {
            let value =
                crate::vm::unstable::static_read(&rt, &path.join(".")).unwrap_or_else(|_| {
                    panic!("{path:?} is admitted but the runtime holds nothing at it")
                });
            assert!(
                Function::try_from(value).is_ok(),
                "{path:?} is admitted but no function in the runtime"
            );
        }
    }

    /// A name is a method of its receiver's type alone: `at` is an
    /// array's, not an object's or a number's, and a key that is no name
    /// is nobody's.
    #[test]
    fn unknown_name_is_none() {
        let arr: Any<A> = [].to_array().to_any();
        let object: Any<A> = [].to_object().to_any();
        assert!(super::method::<A>(&arr, &"at".into()).is_some());
        assert!(super::method::<A>(&object, &"at".into()).is_none());
        assert!(super::method::<A>(&1.0.to_any(), &"at".into()).is_none());
        assert!(super::method::<A>(&arr, &"push".into()).is_none());
        assert!(super::method::<A>(&arr, &0.0.to_any()).is_none());
    }
}
