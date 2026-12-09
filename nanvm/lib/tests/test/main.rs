//! Tests with no JavaScript counterpart.
//!
//! Operator behaviour is *not* tested here. It is described once, as data, in
//! `fjs/nanvm/module.f.js`, and reaches this crate as `gen.corpus/`
//! (see `nanvm/lib/tests/README.md`). What stays hand-written is everything
//! that has nothing to compare against in a JS engine: conversions out of
//! `Any`, `Debug` formatting, bigint limb arithmetic, and the
//! reference-identity guarantee `&&`/`||`/`??`/`?:` make — the shared corpus
//! can prove *which* operand a case selects but not that the selected
//! array/object/function comes back as the very same object, since it lowers
//! every operand to a node of its own and compares by value, not identity.

// The whole generated module keeps the generator's layout, one statement
// per case: rustfmt skips it here, once, rather than at every generated
// function. An inner `#![rustfmt::skip]` in `gen.corpus/` would not do, a
// custom inner tool attribute being unstable.
#[rustfmt::skip]
#[path = "gen.corpus/mod.rs"]
mod generated;
mod harness;

use nanvm_lib::{
    common::default::default,
    sign::Sign,
    vm::{
        Any, Array, BigInt, Function, Nullish, Number, Object, String, ToAny, ToArray, Values,
        unstable::strict_eq,
    },
};

/// `try_into` out of `Any`, for each type that supports it.
#[test]
fn conversions() {
    let n: Any = Nullish::Null.to_any();
    let n: Nullish = n.try_into().unwrap();
    assert_eq!(n, Nullish::Null);

    let t: Any = true.to_any();
    let t: bool = t.try_into().unwrap();
    assert!(t);

    let s: Any = nanvm_lib::vm::String::from_utf8("Hello").into();
    let s: String = s.try_into().unwrap();
    assert_eq!(s, String::from_utf8("Hello"));

    let nan: Any = Number::NAN.to_any();
    let nan: Number = nan.try_into().unwrap();
    assert!(nan.is_nan());

    let nz: Any = Number::from(-0.0).to_any();
    let nz: Number = nz.try_into().unwrap();
    let nz: f64 = nz.into();
    assert_eq!(format!("{nz}"), "-0");
    assert_eq!(1.0 / nz, -f64::INFINITY);
}

#[test]
fn debug_format() {
    let s: Any = nanvm_lib::vm::String::from_utf8("Hello").into();
    let s: String = s.try_into().unwrap();
    assert_eq!(format!("{s:?}"), "\"Hello\"");

    let o: Any = Object::default().to_any();
    let o: Object = o.try_into().unwrap();
    assert_eq!(format!("{o:?}"), "{}");

    let a: Any = Array::default().to_any();
    let a: Array = a.try_into().unwrap();
    assert_eq!(format!("{a:?}"), "[]");

    let b: Any = BigInt::default().to_any();
    let b: BigInt = b.try_into().unwrap();
    assert_eq!(b, default());
    assert_eq!(format!("{b:?}"), "0n");
}

/// `Debug` for bigints at the edges of the one-limb range.
#[test]
fn bigint_debug_format() {
    {
        let bm: BigInt = i64::MIN.into();
        let x = format!("{bm:?}");
        //                0123456789ABCDEF
        assert_eq!(x, "-0x8000000000000000n");
        let i: i64 = i64::MIN;
        let m = i.overflowing_neg().0 as u64;
        assert_eq!(m, 0x8000_0000_0000_0000);
    }

    {
        let bm: BigInt = (i64::MIN + 1).into();
        let x = format!("{bm:?}");
        //                0123456789ABCDEF
        assert_eq!(x, "-0x7FFFFFFFFFFFFFFFn");
        let i: i64 = i64::MIN + 1;
        let m = i.overflowing_neg().0 as u64;
        assert_eq!(m, 0x7FFF_FFFF_FFFF_FFFF);
    }

    {
        let bm: BigInt = i64::MAX.into();
        let x = format!("{bm:?}");
        //               0123456789ABCDEF
        assert_eq!(x, "0x7FFFFFFFFFFFFFFFn");
    }

    {
        let bm: BigInt = u64::MAX.into();
        let x = format!("{bm:?}");
        //               0123456789ABCDEF
        assert_eq!(x, "0xFFFFFFFFFFFFFFFFn");
    }

    {
        let bm: BigInt = 0u64.into();
        let x = format!("{bm:?}");
        assert_eq!(x, "0n");
    }

    {
        let bm: BigInt = 0i64.into();
        let x = format!("{bm:?}");
        assert_eq!(x, "0n");
    }
}

/// Decimal display across limb and decimal-group boundaries.
#[test]
fn bigint_display_format() {
    let zero: BigInt = 0u64.into();
    assert_eq!(zero.to_string(), "0");

    let two_to_64 = BigInt::normalize_new(Sign::Positive, [0, 1]);
    assert_eq!(two_to_64.to_string(), "18446744073709551616");

    let decimal_group_boundary =
        BigInt::normalize_new(Sign::Positive, [10_000_000_000_000_000_000]);
    assert_eq!(decimal_group_boundary.to_string(), "10000000000000000000");

    let max_u128 = BigInt::normalize_new(Sign::Positive, [u64::MAX, u64::MAX]);
    assert_eq!(
        max_u128.to_string(),
        "340282366920938463463374607431768211455"
    );

    let negative = BigInt::normalize_new(Sign::Negative, [0, 1]);
    assert_eq!(negative.to_string(), "-18446744073709551616");
}

/// `Debug` prints a fixed marker: a diagnostic, not a program value, so it
/// carries no text a program could observe.
#[test]
fn format_fn() {
    let f: Function = harness::function_any().try_into().unwrap();
    assert_eq!(format!("{f:?}"), "[Function]");
}

/// `call` runs the code with `self` and the arguments; the code reads its
/// frame through `Function::frame` and its `length` off `self`.
#[test]
fn static_function_call() {
    let frame: Array = [Number::from(10.0).to_any()].to_array();
    let f = Function::static_function(
        |self_, args| {
            let captured = self_.frame().item(0);
            let length = Number::from(f64::from(self_.length())).to_any();
            (captured + args.item(0))? + length
        },
        2,
        frame,
        None,
    );
    assert_eq!(f.length(), 2);
    let args: Array = [Number::from(1.0).to_any()].to_array();
    assert_eq!(f.call(args), Ok(Number::from(13.0).to_any()));
}

/// A function is compared by identity: every construction is a new object,
/// even from the same code and frame, and a clone is the same one.
#[test]
fn function_identity() {
    fn code(_: &Function, _: Values<'_>) -> Result<Any, Any> {
        Ok(Nullish::Undefined.to_any())
    }
    let frame: Array = [].to_array();
    let f = Function::static_function(code, 0, frame.clone(), None);
    let g = Function::static_function(code, 0, frame, None);
    assert_ne!(f, g);
    assert_eq!(f.clone(), f);
    assert_eq!(
        strict_eq(f.clone().to_any(), g.to_any()),
        Ok(false.to_any())
    );
    assert_eq!(strict_eq(f.clone().to_any(), f.to_any()), Ok(true.to_any()));
}

/// The generated `unary_plus` case only asserts *that* `+0n` throws; the
/// message is `nanvm-lib`'s own, so it is pinned here.
#[test]
fn unary_plus_bigint_message() {
    let b: Any = BigInt::default().to_any();
    assert_eq!(
        Any::unary_plus(b),
        Err(nanvm_lib::vm::String::from_utf8(
            "TypeError: Cannot convert a BigInt value to a number"
        )
        .into())
    );
}

/// The generated mixed-numeric cases assert only that they throw; this pins
/// the message owned by `nanvm-lib`.
#[test]
fn mixed_numeric_operands_message() {
    let number: Any = Number::from(1.0).to_any();
    let bigint: Any = BigInt::from(1u64).to_any();
    let expected = Err(nanvm_lib::vm::String::from_utf8(
        "TypeError: Cannot mix BigInt and other types, use explicit conversions",
    )
    .into());
    assert_eq!(number.clone() * bigint.clone(), expected);
    assert_eq!(number - bigint, expected);
}

#[test]
fn bigint_add() {
    let n0: Any = BigInt::default().to_any();
    assert_eq!((n0.clone() + n0.clone()).unwrap(), n0);
    let n2: Any = BigInt::from(2u64).to_any();
    let n4: Any = BigInt::from(4u64).to_any();
    assert_eq!((n0.clone() + n2.clone()).unwrap(), n2);
    assert_eq!(
        (n2.clone() + n4.clone()).unwrap(),
        BigInt::from(6u64).to_any()
    );
}

/// Multi-limb subtraction, which the shared data cannot reach: its bigints
/// all fit in an `i64`.
#[test]
fn bigint_sub() {
    let minuend: Any = BigInt::normalize_new(Sign::Positive, [0, 1, 1]).to_any();
    let subtrahend: Any = BigInt::normalize_new(Sign::Positive, [1, 1]).to_any();
    let expected: Any = BigInt::normalize_new(Sign::Positive, [u64::MAX, u64::MAX, 0]).to_any();
    assert_eq!((minuend.clone() - subtrahend.clone()).unwrap(), expected);
    let negative_expected: Any =
        BigInt::normalize_new(Sign::Negative, [u64::MAX, u64::MAX, 0]).to_any();
    assert_eq!((subtrahend - minuend).unwrap(), negative_expected);
}

/// Multi-limb multiplication, which the shared data cannot reach: its bigints
/// all fit in an `i64`.
#[test]
fn bigint_mul() {
    let n0: Any = BigInt::default().to_any();
    let n1: Any = BigInt::from(1u64).to_any();
    assert_eq!((n1.clone() * n0.clone()).unwrap(), n0);
    assert_eq!((n0.clone() * n1.clone()).unwrap(), n0);

    let n_minus1: Any = BigInt::from(-1i64).to_any();
    assert_eq!((n_minus1.clone() * n0.clone()).unwrap(), n0);
    assert_eq!((n0.clone() * n_minus1.clone()).unwrap(), n0);
    assert_eq!((n_minus1.clone() * n_minus1.clone()).unwrap(), n1);

    let a: Any = BigInt::normalize_new(Sign::Positive, [1, 2, 3, 4]).to_any();
    let b: Any = BigInt::normalize_new(Sign::Positive, [5, 6, 7]).to_any();
    let expected: Any = BigInt::normalize_new(Sign::Positive, [5, 16, 34, 52, 45, 28]).to_any();
    assert_eq!((a.clone() * b.clone()).unwrap(), expected);
    assert_eq!((b.clone() * a.clone()).unwrap(), expected);

    let a: Any = BigInt::normalize_new(Sign::Negative, [u64::MAX]).to_any();
    let expected: Any = BigInt::normalize_new(Sign::Positive, [1, u64::MAX - 1]).to_any();
    assert_eq!((a.clone() * a.clone()).unwrap(), expected);

    let b: Any = BigInt::normalize_new(Sign::Negative, [u64::MAX, u64::MAX, u64::MAX]).to_any();
    let expected: Any =
        BigInt::normalize_new(Sign::Positive, [1, u64::MAX, u64::MAX, u64::MAX - 1]).to_any();
    assert_eq!((a.clone() * b.clone()).unwrap(), expected);
    assert_eq!((b.clone() * a.clone()).unwrap(), expected);
}

/// A `nanvm-lib` normalization invariant: there is no negative zero bigint.
#[test]
fn bigint_negative_zero() {
    let mn0: BigInt = BigInt::normalize_new(Sign::Negative, []);
    let n0: BigInt = BigInt::default();
    assert_eq!(mn0, n0);
}

/// `&&`/`||`/`??`/`?:` select an operand rather than deriving a new value —
/// see the module doc comment for why the shared corpus cannot pin this.
/// `Array`/`Object`/`Function` equality is `ptr_eq` (their `partial_eq.rs`),
/// so comparing the result against the very `Any` handed in — not a fresh,
/// equal-content one — is what actually proves the selected operand comes
/// back unchanged rather than reconstructed. A lazy operand is a thunk, so
/// the one handed in is what the thunk answers.
#[test]
fn reference_identity_selection() {
    let array: Any = Array::default().to_any();
    let object: Any = Object::default().to_any();
    let function: Any = harness::function_any();

    // `&&`: a reference-typed value is always truthy, so it can only ever be
    // the discarded left or the selected right — never returned via the
    // "falsy self" branch, which no reference type can take.
    assert_eq!(
        Any::logical_and(true.to_any(), || Ok(array.clone())).unwrap(),
        array
    );

    // `||`: always-truthy on the left selects itself; on the right it is
    // selected whenever the left is falsy.
    assert_eq!(
        Any::logical_or(object.clone(), || Ok(Number::from(0.0).to_any())).unwrap(),
        object
    );
    assert_eq!(
        Any::logical_or(false.to_any(), || Ok(function.clone())).unwrap(),
        function
    );

    // `??`: never-nullish on the left selects itself; on the right it is
    // selected whenever the left is nullish.
    assert_eq!(
        Any::nullish_coalescing(array.clone(), || Ok(Number::from(0.0).to_any())).unwrap(),
        array
    );
    assert_eq!(
        Any::nullish_coalescing(Nullish::Null.to_any(), || Ok(object.clone())).unwrap(),
        object
    );

    // `?:`: both branches.
    assert_eq!(
        Any::conditional(true.to_any(), || Ok(function.clone()), || Ok(array.clone())).unwrap(),
        function
    );
    assert_eq!(
        Any::conditional(false.to_any(), || Ok(array.clone()), || Ok(object.clone())).unwrap(),
        object
    );
}

/// The unselected operand is never established: each thunk below answers
/// `Err`, which `unwrap` would panic on, and the value that comes back is
/// the left operand or the selected arm. The corpus proves the same through
/// its `unreached` operand (`fjs/nanvm/module.f.js`); this is the
/// hand-written statement of the contract the four signatures carry.
#[test]
fn unselected_operand_not_established() {
    let boom =
        || -> Result<Any, Any> { Err(nanvm_lib::vm::String::from_utf8("not established").into()) };
    assert_eq!(
        Any::logical_and(false.to_any(), boom).unwrap(),
        false.to_any()
    );
    assert_eq!(Any::logical_or(true.to_any(), boom).unwrap(), true.to_any());
    assert_eq!(
        Any::nullish_coalescing(false.to_any(), boom).unwrap(),
        false.to_any()
    );
    assert_eq!(
        Any::conditional(true.to_any(), || Ok(Number::from(1.0).to_any()), boom).unwrap(),
        Number::from(1.0).to_any()
    );
    assert_eq!(
        Any::conditional(false.to_any(), boom, || Ok(Number::from(2.0).to_any())).unwrap(),
        Number::from(2.0).to_any()
    );
    // And the selected one is: its throw is the operation's.
    assert_eq!(
        Any::logical_and(true.to_any(), boom),
        Err(nanvm_lib::vm::String::from_utf8("not established").into())
    );
}

#[test]
fn generated_operator_cases() {
    generated::all();
}
