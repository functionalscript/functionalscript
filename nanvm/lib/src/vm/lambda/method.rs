use super::descriptor::argument;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, Function, Number, String, ToAny, array::callback::callback, error},
};

/// A built-in member function: the receiver and the arguments, already the
/// `Array` a call spreads — `Member::call` converts them before any
/// built-in runs, throwing for a non-array as `Any::call` does — answering
/// the value or the throw. The receiver is of the type whose table
/// [`method`] found the function in, so an adapter's `T::try_from(receiver)?`
/// cannot throw.
pub(crate) type Method = fn(Any, Array) -> Result<Any, Any>;

/// The built-in member function a key names on the receiver's type, for
/// the receiver a call step has found no own property on. The names a
/// module may call are `allowedCalls` in `fjs/js/prototype`, and which of
/// them this table answers, type by type, is
/// `nanvm/lib/todo/member-functions.md`; a name the table lacks is `None`,
/// and the call throws as JavaScript throws on a type without the method.
///
/// `toString` needs no receiver type: every type has it. Every other name
/// is the receiver type's own table, one function per type below.
pub(crate) fn method(receiver: &Any, key: &Any) -> Option<Method> {
    if key.is_str("toString") {
        return Some(to_string);
    }
    match receiver {
        Any::Array(_) => lookup(array(), key),
        Any::String(_) => lookup(super::string::string(), key),
        Any::Number(_) => lookup(super::number::number(), key),
        _ => None,
    }
}

/// Explicit native calls also admit the three array operations supplied by
/// the default runtime. Ordinary calls obtain them from the supplied runtime.
pub(super) fn native_method(receiver: &Any, key: &Any) -> Option<Method> {
    method(receiver, key).or_else(|| match receiver {
        Any::Array(_) => lookup(
            [
                ("map", legacy_adapter!(Array, array_map)),
                ("reduce", legacy_adapter!(Array, array_reduce)),
                ("reduceRight", legacy_adapter!(Array, array_reduce_right)),
            ],
            key,
        ),
        _ => None,
    })
}

/// The entry of `table` whose name is `key`.
fn lookup<const N: usize>(table: [(&str, Method); N], key: &Any) -> Option<Method> {
    table
        .into_iter()
        .find(|(name, _)| key.is_str(name))
        .map(|(_, m)| m)
}

/// `Array.prototype`'s.
fn array() -> [(&'static str, Method); 19] {
    [
        ("at", legacy_adapter!(Array, array_at)),
        ("every", legacy_adapter!(Array, array_every)),
        ("filter", legacy_adapter!(Array, array_filter)),
        ("find", legacy_adapter!(Array, array_find)),
        ("findIndex", legacy_adapter!(Array, array_find_index)),
        ("findLast", legacy_adapter!(Array, array_find_last)),
        (
            "findLastIndex",
            legacy_adapter!(Array, array_find_last_index),
        ),
        ("flat", legacy_adapter!(Array, array_flat)),
        ("flatMap", legacy_adapter!(Array, array_flat_map)),
        ("includes", legacy_adapter!(Array, array_includes)),
        ("indexOf", legacy_adapter!(Array, array_index_of)),
        ("join", legacy_adapter!(Array, array_join)),
        ("lastIndexOf", legacy_adapter!(Array, array_last_index_of)),
        ("slice", legacy_adapter!(Array, array_slice)),
        ("some", legacy_adapter!(Array, array_some)),
        ("toReversed", legacy_adapter!(Array, array_to_reversed)),
        ("toSorted", legacy_adapter!(Array, array_to_sorted)),
        ("toSpliced", legacy_adapter!(Array, array_to_spliced)),
        ("with", legacy_adapter!(Array, array_with)),
    ]
}

/// A search's position as JavaScript answers it: the index, or `-1`.
pub(super) fn index_or_minus_one(found: Option<u32>) -> Any {
    Number::from(found.map_or(-1.0, f64::from)).to_any()
}

/// `Ok(x?.to_any())`, the last step of an adapter whose typed method
/// returns a value convertible to `Any`, as in `s.slice(…).to_any_result()`.
pub(super) trait ToAnyResult {
    fn to_any_result(self) -> Result<Any, Any>;
}

impl<T> ToAnyResult for Result<T, Any>
where
    Any: From<T>,
{
    fn to_any_result(self) -> Result<Any, Any> {
        self.map(Any::from)
    }
}

/// `toString()`: a dispatch to `Any::to_string`, the `String(x)` conversion,
/// which answers what the method answers for a number, a boolean, a
/// bigint, a string, an object and an array — except that a number and a
/// bigint read a radix (`vm/number/format.rs`, `vm/bigint/radix.rs`). A
/// function answers its text, and one without text is refused, as the
/// conversion refuses it. Every other type's `toString` ignores its
/// arguments, as JavaScript's does.
pub(super) fn to_string(receiver: Any, args: Array) -> Result<Any, Any> {
    to_string_radix(receiver, args.argument(0))
}

pub(super) fn to_string_radix(receiver: Any, arg: Any) -> Result<Any, Any> {
    let radix = match receiver {
        Any::Number(_) | Any::BigInt(_) => radix(arg)?,
        _ => 10,
    };
    if radix == 10 {
        return receiver.to_string().map(|s| s.to_any());
    }
    match receiver {
        Any::Number(n) => Ok(n.to_radix_string(radix)?.to_any()),
        Any::BigInt(b) => Ok(String::from_utf8(b.to_radix_string(radix).as_str()).to_any()),
        _ => unreachable!("only a number or a bigint reads a radix"),
    }
}

/// A `toString` radix: `10` when `undefined`, else `ToIntegerOrInfinity`
/// of it, which must be `2` to `36` or is the `RangeError` JavaScript
/// throws — checked before the number is looked at, so `NaN.toString(1)`
/// throws too.
fn radix(radix: Any) -> Result<u32, Any> {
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
pub(super) fn array_at(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver.at(argument(args, 0))
}

/// `Array.prototype.includes`, `vm/array/includes.rs`.
pub(super) fn array_includes(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver
        .includes(&argument(args, 0), argument(args, 1))
        .to_any_result()
}

/// `Array.prototype.indexOf`, `vm/array/index_of.rs`.
pub(super) fn array_index_of(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let found = receiver.index_of(&argument(args, 0), argument(args, 1))?;
    Ok(index_or_minus_one(found))
}

/// `Array.prototype.slice`, `vm/array/slice.rs`.
pub(super) fn array_slice(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver
        .slice(argument(args, 0), argument(args, 1))
        .to_any_result()
}

/// `Array.prototype.toReversed`, `vm/array/to_reversed.rs`.
pub(super) fn array_to_reversed(receiver: Array, _: &[Any]) -> Result<Any, Any> {
    Ok(receiver.to_reversed().to_any())
}

/// `Array.prototype.toSpliced`, `vm/array/to_spliced.rs`: whether `start`
/// and `skip` were passed decides how many elements go, so both are read
/// as present or not.
pub(super) fn array_to_spliced(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver
        .to_spliced(
            args.first().cloned(),
            args.get(1).cloned(),
            Array::from_slice(args.get(2..).unwrap_or_default()),
        )
        .to_any_result()
}

/// `Array.prototype.with`, `vm/array/with.rs`.
pub(super) fn array_with(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver
        .with(argument(args, 0), argument(args, 1))
        .to_any_result()
}

/// The receiver and the callback of an iteration or a fold, the callback
/// checked before anything is visited (`vm/array/callback.rs`). A second
/// argument, `thisArg`, is never read: no function here reads `this`.
fn with_callback(receiver: Array, args: &[Any]) -> Result<(Array, Function), Any> {
    Ok((receiver, callback(argument(args, 0))?))
}

/// `Array.prototype.every`, `vm/array/every.rs`.
pub(super) fn array_every(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.every(&f).to_any_result()
}

/// `Array.prototype.some`, `vm/array/some.rs`.
pub(super) fn array_some(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.some(&f).to_any_result()
}

/// `Array.prototype.find`, `vm/array/find.rs`.
pub(super) fn array_find(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.find(&f)
}

/// `Array.prototype.findLast`, `vm/array/find.rs`.
pub(super) fn array_find_last(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.find_last(&f)
}

/// `Array.prototype.findIndex`, `vm/array/find_index.rs`.
pub(super) fn array_find_index(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    Ok(index_or_minus_one(a.find_index(&f)?))
}

/// `Array.prototype.findLastIndex`, `vm/array/find_last_index.rs`.
pub(super) fn array_find_last_index(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    Ok(index_or_minus_one(a.find_last_index(&f)?))
}

/// `Array.prototype.filter`, `vm/array/filter.rs`.
pub(super) fn array_filter(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.filter(&f).to_any_result()
}

/// The callback check uses the diagnostic of the shared `map` body,
/// including when the receiver is empty.
pub(super) fn array_map(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    receiver.map(argument(args, 0)).to_any_result()
}

/// `Array.prototype.reduce`, `vm/array/reduce.rs`: the initial value read
/// only when passed, since `[].reduce(f)` throws where
/// `[].reduce(f, undefined)` answers `undefined`.
pub(super) fn array_reduce(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.reduce(&f, args.get(1).cloned())
}

/// `Array.prototype.reduceRight`, `vm/array/reduce.rs`.
pub(super) fn array_reduce_right(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.reduce_right(&f, args.get(1).cloned())
}

/// `Array.prototype.flat`, `vm/array/flat.rs`: the depth `1` when absent or
/// `undefined`, and otherwise `ToIntegerOrInfinity` of it, a bigint's throw
/// included.
pub(super) fn array_flat(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let a = receiver;
    let depth = argument(args, 0)
        .defined()
        .map_or(Ok(1.0), Any::to_integer_or_infinity)?;
    a.flat(depth).to_any_result()
}

/// `Array.prototype.flatMap`, `vm/array/flat.rs`.
pub(super) fn array_flat_map(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let (a, f) = with_callback(receiver, args)?;
    a.flat_map(&f).to_any_result()
}

/// `Array.prototype.toSorted`, `vm/array/to_sorted.rs`: the comparator
/// `undefined`, passed or not, or a function, and anything else — `null`
/// included — the `TypeError` JavaScript throws before any element is read.
pub(super) fn array_to_sorted(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let compare = argument(args, 0)
        .defined()
        .map(|c| match c {
            Any::Function(f) => Ok(f),
            _ => Err(error::invalid_comparison_function()),
        })
        .transpose()?;
    receiver.to_sorted(compare).to_any_result()
}

/// `Array.prototype.join`, `vm/array/join.rs`: the separator `","` when
/// absent or `undefined`, and otherwise `ToString` of it, so `null` joins
/// with `"null"`.
pub(super) fn array_join(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let a = receiver;
    let separator = match argument(args, 0).defined() {
        None => crate::vm::String::from_static(&crate::vm::known_strings::COMMA),
        // Fewer than two elements never place the separator, so it is
        // converted for its throws alone.
        Some(separator) if a.length() < 2 => {
            separator.to_string_unused()?;
            crate::vm::String::from_static(&crate::vm::known_strings::EMPTY)
        }
        // The shared conversion calls an object's own `toString`, answers
        // a function's text, and refuses a function without one.
        Some(separator) => separator.to_string()?,
    };
    a.join(separator).to_any_result()
}

/// `Array.prototype.lastIndexOf`, `vm/array/last_index_of.rs`: the one of
/// the three whose position is read only when passed.
pub(super) fn array_last_index_of(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    let found = receiver.last_index_of(&argument(args, 0), args.get(1).cloned())?;
    Ok(index_or_minus_one(found))
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::{identity, no_args, returns, rt, throws};
    use crate::{
        common::sized_index::SizedIndex,
        vm::{Any, Array, BigInt, Function, Nullish, ToAny, ToArray, ToObject, error},
    };

    fn to_string_with(receiver: Any, radix: Any) -> Result<Any, Any> {
        receiver
            .dot(crate::vm::String::from_utf8("toString").into())
            .end_call(&rt(), || Ok([radix].to_array().to_any()))
    }

    /// A radix on a number or a bigint: the default reads as radix ten, any
    /// other throws until radixes land, rather than answer in radix ten
    /// (`member-functions.md`). Other types ignore the argument.
    #[test]
    fn to_string_radix() {
        let n = |v: f64| v.to_any();
        let b = || BigInt::from(-255i64).to_any();
        let out_of_range = Err(error::argument_out_of_range("toString", 2, 36));
        assert_eq!(
            to_string_with(n(255.0), 10.0.to_any()),
            Ok(crate::vm::String::from_utf8("255").into())
        );
        assert_eq!(
            to_string_with(n(255.0), Any::undefined()),
            Ok(crate::vm::String::from_utf8("255").into())
        );
        assert_eq!(
            to_string_with(n(255.0), 16.0.to_any()),
            Ok(crate::vm::String::from_utf8("ff").into())
        );
        assert_eq!(
            to_string_with(n(255.0), 16.9.to_any()),
            Ok(crate::vm::String::from_utf8("ff").into())
        );
        assert_eq!(
            to_string_with(n(255.0), crate::vm::String::from_utf8("2").into()),
            Ok(crate::vm::String::from_utf8("11111111").into())
        );
        assert_eq!(to_string_with(n(255.0), 1.0.to_any()), out_of_range);
        assert_eq!(to_string_with(n(f64::NAN), 37.0.to_any()), out_of_range);
        assert!(to_string_with(n(0.5), 2.0.to_any()).is_err());
        assert_eq!(
            to_string_with(b(), 36.0.to_any()),
            Ok(crate::vm::String::from_utf8("-73").into())
        );
        assert_eq!(
            to_string_with(b(), 10.0.to_any()),
            Ok(crate::vm::String::from_utf8("-255").into())
        );
        assert_eq!(
            to_string(b()),
            Ok(crate::vm::String::from_utf8("-255").into())
        );
        assert_eq!(
            to_string_with([1.0.to_any()].to_array().to_any(), 1.0.to_any()),
            Ok(crate::vm::String::from_utf8("1").into())
        );
        assert_eq!(
            to_string_with(true.to_any(), 16.0.to_any()),
            Ok(crate::vm::String::from_utf8("true").into())
        );
    }

    fn to_string(receiver: Any) -> Result<Any, Any> {
        receiver
            .dot(crate::vm::String::from_utf8("toString").into())
            .end_call(&rt(), no_args)
    }

    /// `toString()` on every type answers what `String(x)` answers.
    #[test]
    fn to_string_on_every_type() {
        assert_eq!(
            to_string(1.5.to_any()),
            Ok(crate::vm::String::from_utf8("1.5").into())
        );
        assert_eq!(
            to_string(true.to_any()),
            Ok(crate::vm::String::from_utf8("true").into())
        );
        assert_eq!(
            to_string(crate::vm::String::from_utf8("ab").into()),
            Ok(crate::vm::String::from_utf8("ab").into())
        );
        assert_eq!(
            to_string([].to_object().to_any()),
            Ok(crate::vm::String::from_utf8("[object Object]").into())
        );
        assert_eq!(
            to_string(
                [1.0.to_any(), crate::vm::String::from_utf8("b").into()]
                    .to_array()
                    .to_any()
            ),
            Ok(crate::vm::String::from_utf8("1,b").into())
        );
        let f: Any = returns(1.0.to_any());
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
        let joined = |a: Any| {
            a.dot(crate::vm::String::from_utf8("join").into())
                .end_call(&rt(), || Ok([g()].to_array().to_any()))
        };
        assert_eq!(
            joined([].to_array().to_any()),
            Ok(crate::vm::String::from_utf8("").into())
        );
        assert_eq!(
            joined([1.0.to_any()].to_array().to_any()),
            Ok(crate::vm::String::from_utf8("1").into())
        );
        // An array separator converts through its elements, so a function
        // inside it, however deep, is skipped too.
        let join_with = |separator: Any| {
            let empty: Any = [].to_array().to_any();
            empty
                .dot(crate::vm::String::from_utf8("join").into())
                .end_call(&rt(), move || Ok([separator.clone()].to_array().to_any()))
        };
        assert_eq!(
            join_with([g()].to_array().to_any()),
            Ok(crate::vm::String::from_utf8("").into())
        );
        assert_eq!(
            join_with([[g()].to_array().to_any()].to_array().to_any()),
            Ok(crate::vm::String::from_utf8("").into())
        );
        let own_inside: Any = [[(crate::vm::String::from_utf8("toString"), g())]
            .to_object()
            .to_any()]
        .to_array()
        .to_any();
        // An element's own `toString` is still called, for its throws.
        assert_eq!(
            join_with(own_inside),
            Ok(crate::vm::String::from_utf8("").into())
        );
        let boom = throws(crate::vm::String::from_utf8("boom").into());
        let throwing_inside: Any = [[(crate::vm::String::from_utf8("toString"), boom)]
            .to_object()
            .to_any()]
        .to_array()
        .to_any();
        assert_eq!(
            join_with(throwing_inside),
            Err(crate::vm::String::from_utf8("boom").into())
        );
        let own: Any = [(crate::vm::String::from_utf8("toString"), g())]
            .to_object()
            .to_any();
        let empty: Any = [].to_array().to_any();
        assert_eq!(
            empty
                .dot(crate::vm::String::from_utf8("join").into())
                .end_call(&rt(), || Ok([own].to_array().to_any())),
            Ok(crate::vm::String::from_utf8("").into())
        );
        let f = || returns(1.0.to_any());
        let join = |a: Any, separator: Any| {
            a.dot(crate::vm::String::from_utf8("join").into())
                .end_call(&rt(), || Ok([separator].to_array().to_any()))
        };
        let separator: Any = [(crate::vm::String::from_utf8("toString"), f())]
            .to_object()
            .to_any();
        let pair = || [0.0.to_any(), 2.0.to_any()].to_array().to_any();
        assert_eq!(
            join(pair(), separator),
            Ok(crate::vm::String::from_utf8("012").into())
        );
        assert_eq!(
            join(
                [f()].to_array().to_any(),
                crate::vm::String::from_utf8(",").into()
            ),
            Err(error::function_text())
        );
    }

    /// A position that is an object with its own `valueOf` calls it:
    /// `[0, 1].slice({ valueOf: () => 1 })` is `[1]`.
    #[test]
    fn slice_calls_an_own_value_of() {
        let f: Any = returns(1.0.to_any());
        let start: Any = [(crate::vm::String::from_utf8("valueOf"), f)]
            .to_object()
            .to_any();
        let a: Any = [0.0.to_any(), 1.0.to_any()].to_array().to_any();
        let sliced = a
            .dot(crate::vm::String::from_utf8("slice").into())
            .end_call(&rt(), || Ok([start].to_array().to_any()));
        assert_eq!(
            sliced.and_then(to_string),
            Ok(crate::vm::String::from_utf8("1").into())
        );
    }

    /// Through a region as well: `a?.toString()`, `(a?.toString)()`, and
    /// `a?.b.toString()` reading then calling.
    #[test]
    fn to_string_in_a_region() {
        let arr: Any = [1.0.to_any(), 2.0.to_any()].to_array().to_any();
        assert_eq!(
            arr.clone()
                .option_dot(|| Ok(crate::vm::String::from_utf8("toString").into()))
                .call(&rt(), no_args)
                .end(),
            Ok(crate::vm::String::from_utf8("1,2").into())
        );
        assert_eq!(
            arr.clone()
                .option_dot(|| Ok(crate::vm::String::from_utf8("toString").into()))
                .end_call(&rt(), no_args),
            Ok(crate::vm::String::from_utf8("1,2").into())
        );
        let o: Any = [(crate::vm::String::from_utf8("b"), arr)]
            .to_object()
            .to_any();
        assert_eq!(
            o.option_dot(|| Ok(crate::vm::String::from_utf8("b").into()))
                .dot(|| Ok(crate::vm::String::from_utf8("toString").into()))
                .call(&rt(), no_args)
                .end(),
            Ok(crate::vm::String::from_utf8("1,2").into())
        );
    }

    /// `at` on an array, through a call: the index converted, the end
    /// counted from, out of range `undefined`, and a missing argument
    /// element `0`.
    #[test]
    fn array_at() {
        let arr: Any = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
            .to_array()
            .to_any();
        let at = |index: Any| {
            arr.clone()
                .dot(crate::vm::String::from_utf8("at").into())
                .end_call(&rt(), || Ok([index].to_array().to_any()))
        };
        assert_eq!(at(0.0.to_any()), Ok(1.0.to_any()));
        assert_eq!(at((-1.0f64).to_any()), Ok(3.0.to_any()));
        assert_eq!(
            at(crate::vm::String::from_utf8("1").into()),
            Ok(2.0.to_any())
        );
        assert_eq!(at(3.0.to_any()), Ok(Any::undefined()));
        assert_eq!(
            arr.dot(crate::vm::String::from_utf8("at").into())
                .end_call(&rt(), no_args),
            Ok(1.0.to_any())
        );
    }

    #[test]
    fn array_reductions_through_stock_and_explicit_native_calls() {
        let runtime = rt();
        let empty = Array::default().to_any();
        let three = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
            .to_array()
            .to_any();
        let subtract = Function::static_function(
            |_, args| Any::argument(args, 0) - Any::argument(args, 1),
            2,
            [].to_array(),
            None,
        )
        .to_any();
        for (name, unseeded, first_index) in [("reduce", -4.0, 0), ("reduceRight", 0.0, 2)] {
            let check = |receiver: &Any, args: Array, expected: Result<Any, Any>| {
                assert_eq!(
                    receiver
                        .clone()
                        .dot(crate::vm::String::from_utf8(name).into())
                        .end_call(&runtime, || Ok(args.clone().to_any())),
                    expected
                );
                assert_eq!(
                    receiver
                        .clone()
                        .dot(crate::vm::String::from_utf8(name).into())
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
            let seed = [].to_object().to_any();
            let first_arguments = [
                seed.clone(),
                f64::from(first_index + 1).to_any(),
                f64::from(first_index).to_any(),
                three.clone(),
            ]
            .to_array();
            let fail = Function::static_function(
                |this, args| {
                    assert_eq!(args.len(), 4);
                    for (actual, expected) in args.iter().zip(this.frame().iter()) {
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
        let values: Array = [[].to_object().to_any(), [].to_object().to_any()].to_array();
        let receiver = values.clone().to_any();
        let empty = [].to_array().to_any();
        let key: Any = crate::vm::String::from_utf8("map").into();
        assert!(super::method(&receiver, &key).is_none());
        assert!(
            receiver
                .clone()
                .dot(key.clone())
                .end_call(&Any::undefined(), || Ok([identity()].to_array().to_any()))
                .is_err()
        );
        for native in [false, true] {
            let map = |array: &Any, args: Array| {
                let member = array.clone().dot(key.clone());
                let args = || Ok(args.to_any());
                if native {
                    member.end_call_native(args)
                } else {
                    member.end_call(&runtime, args)
                }
            };
            let mapped = map(
                &receiver,
                [identity(), crate::vm::String::from_utf8("thisArg").into()].to_array(),
            )
            .unwrap();
            assert_ne!(mapped, receiver);
            let mapped = Array::try_from(mapped).unwrap();
            assert_eq!(mapped.length(), 2);
            for index in 0..2 {
                let args = Array::try_from(mapped.item(index)).unwrap();
                assert_eq!(args.length(), 3);
                assert_eq!(args.item(0), values.item(index));
                assert_eq!(args.item(1), f64::from(index).to_any());
                assert_eq!(args.item(2), receiver);
            }
            let mapped_empty = map(&empty, [identity()].to_array()).unwrap();
            assert_ne!(mapped_empty, empty);
            assert_eq!(Array::try_from(mapped_empty).unwrap().length(), 0);
            assert_eq!(
                map(&empty, [].to_array()),
                Err(crate::vm::String::from_utf8("Array.prototype.map: not a function").into())
            );
            let throw_element = Function::static_function(
                |_, args| Err(Any::argument(args, 0)),
                1,
                [].to_array(),
                None,
            );
            assert_eq!(
                map(&receiver, [throw_element.to_any()].to_array()),
                Err(values.item(0))
            );
        }
    }

    #[test]
    fn own_array_method_names_shadow_ordinary_and_explicit_native_calls() {
        let marker = [].to_object().to_any();
        let throwing_runtime = [(
            crate::vm::String::from_utf8("dot"),
            throws(crate::vm::String::from_utf8("lookup").into()),
        )]
        .to_object()
        .to_any();
        for name in ["map", "reduce", "reduceRight"] {
            let object = [(crate::vm::String::from_utf8(name), returns(marker.clone()))]
                .to_object()
                .to_any();
            assert_eq!(
                object
                    .clone()
                    .dot(crate::vm::String::from_utf8(name).into())
                    .end_call(&throwing_runtime, no_args),
                Ok(marker.clone())
            );
            assert_eq!(
                object
                    .dot(crate::vm::String::from_utf8(name).into())
                    .end_call_native(no_args),
                Ok(marker.clone())
            );
        }
    }

    /// Array and string concatenation have no native fallback. The common
    /// body spreads arrays once, retains their elements and converts string
    /// arguments through the ordinary String operation.
    #[test]
    fn concat_uses_the_common_runtime() {
        let child: Any = [].to_object().to_any();
        let values: Array = [child.clone(), 1.0.to_any()].to_array();
        let receiver = values.clone().to_any();
        let key: Any = crate::vm::String::from_utf8("concat").into();
        for value in [receiver.clone(), crate::vm::String::from_utf8("x").into()] {
            assert!(super::method(&value, &key).is_none());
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
        assert_eq!(Array::try_from(copied).unwrap().item(0), child);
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
        assert_eq!(joined.item(0), child);
        assert_eq!(joined.item(2), 2.0.to_any());
        assert_eq!(joined.item(3), nested);
        assert_eq!(joined.item(4), child);
        assert_eq!(joined.item(5), Any::undefined());

        let text: Any = crate::vm::String::from_utf8("x").into();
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
            Ok(crate::vm::String::from_utf8("x1nullundefined").into())
        );
    }

    /// A receiver of each type the completeness table names.
    fn receiver(type_: &str) -> Any {
        match type_ {
            "Object" => [].to_object().to_any(),
            "Array" => [].to_array().to_any(),
            "String" => crate::vm::String::from_utf8("").into(),
            "Number" => 0.0.to_any(),
            "Boolean" => true.to_any(),
            "BigInt" => BigInt::from(0i64).to_any(),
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
        let bound = |type_: &str, table: &[(&str, super::Method)]| {
            for (name, _) in table {
                assert!(
                    answered(type_, name),
                    "({type_:?}, {name:?}) is bound natively but not answered"
                );
            }
        };
        bound("Array", &super::array());
        bound("String", &super::super::string::string());
        bound("Number", &super::super::number::number());
        let dot = rt()
            .dot(crate::vm::String::from_utf8("dot").into())
            .end()
            .unwrap();
        let has = |(type_, name): &(&str, &str)| {
            let r = receiver(type_);
            let key: Any = crate::vm::String::from_utf8(name).into();
            super::method(&r, &key).is_some()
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
        let arr: Any = [].to_array().to_any();
        let object: Any = [].to_object().to_any();
        assert!(super::method(&arr, &crate::vm::String::from_utf8("at").into()).is_some());
        assert!(super::method(&object, &crate::vm::String::from_utf8("at").into()).is_none());
        assert!(super::method(&1.0.to_any(), &crate::vm::String::from_utf8("at").into()).is_none());
        assert!(super::method(&arr, &crate::vm::String::from_utf8("push").into()).is_none());
        assert!(super::method(&arr, &0.0.to_any()).is_none());
    }
}
