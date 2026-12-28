use crate::vm::{
    Any, Array, Object, Ref, StaticString, String, error, known_strings, primitive::Primitive,
    throw,
};

/// Preferred type for coercion to primitive, as per ECMAScript specification.
/// <https://tc39.es/ecma262/#sec-toprimitive>
/// Note that preferredType can be absent - we express that by using None value of
/// Option<ToPrimitivePreferredType>.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToPrimitivePreferredType {
    Number,
    String,
}

fn value_of(_: &Array) -> Option<Primitive> {
    // https://tc39.es/ecma262/#sec-object.prototype.valueof
    // The stock method answers the array itself, which is not a primitive.
    None
}

fn arr_to_string(a: &Array) -> Option<Primitive> {
    // https://tc39.es/ecma262/#sec-array.prototype.tostring
    // https://tc39.es/ecma262/#sec-array.prototype.join
    // The stock method: an array owns only its elements and `length`, never a "toString" or a
    // "join", so this is the built-in `join` with its default separator.
    Some(Primitive::String(
        a.join(&String::from_static(&known_strings::COMMA)),
    ))
}

/// A method `OrdinaryToPrimitive` tries: its name, and what the stock
/// method answers when the object does not own one — `None` for
/// <https://tc39.es/ecma262/#sec-object.prototype.valueof>, which answers
/// the object itself, not a primitive, and `"[object Object]"` for
/// <https://tc39.es/ecma262/#sec-object.prototype.tostring>.
type ConversionMethod = (&'static StaticString, Option<&'static StaticString>);

const VALUE_OF: ConversionMethod = (&known_strings::VALUE_OF, None);

const TO_STRING: ConversionMethod = (&known_strings::TO_STRING, Some(&known_strings::OBJECT_TEXT));

/// <https://tc39.es/ecma262/#sec-ordinarytoprimitive>: the hint picks the
/// order of the two methods, `[value_of, to_string]`, and the first to
/// answer a primitive is the result. `call` runs one method on the operand,
/// so an object and an array share the one ordering rule.
fn ordinary_to_primitive<M>(
    preferred_type: ToPrimitivePreferredType,
    [value_of, to_string]: [M; 2],
    call: impl FnMut(M) -> Option<Primitive>,
) -> Primitive {
    let order = match preferred_type {
        ToPrimitivePreferredType::Number => [value_of, to_string],
        ToPrimitivePreferredType::String => [to_string, value_of],
    };
    order
        .into_iter()
        .find_map(call)
        .unwrap_or_else(|| throw(error::cannot_convert_to_primitive()))
}

/// One method of `OrdinaryToPrimitive` on an object.
///
/// An own property shadows the stock method, as it does for an explicit
/// call (`Member`). One that is no function is skipped. A function is
/// called with no arguments and without a receiver, as `Member`'s call is:
/// no FunctionalScript function reads `this`. Its throw propagates, and a
/// result that is not a primitive moves on, unconverted, so the conversion
/// never recurses through a result.
fn obj_method(o: &Object, (name, stock): ConversionMethod) -> Option<Primitive> {
    match o
        .own_property(&String::from_static(name))
        .map(crate::vm::ViewAny::try_function)
    {
        Some(Some(f)) => Primitive::try_from(f.call_args(crate::vm::Values::new(&[]))).ok(),
        Some(None) => None,
        None => stock.map(|s| Primitive::String(String::from_static(s))),
    }
}

impl Any {
    /// Coerces the value to a primitive, propagating any throw from its conversion methods.
    /// <https://tc39.es/ecma262/#sec-toprimitive>
    pub fn to_primitive(self, preferred_type: Option<ToPrimitivePreferredType>) -> Primitive {
        // https://tc39.es/ecma262/#sec-ordinarytoprimitive - point 2 defaults to number preference
        let preferred_type = preferred_type.unwrap_or(ToPrimitivePreferredType::Number);
        let value = match Primitive::try_from(self) {
            Ok(p) => return p,
            Err(value) => value,
        };
        value.convert_object(preferred_type)
    }

    pub(super) fn convert_object(&self, preferred_type: ToPrimitivePreferredType) -> Primitive {
        match self.unpack_ref() {
            Ref::Object(o) => {
                ordinary_to_primitive(preferred_type, [VALUE_OF, TO_STRING], |m| obj_method(o, m))
            }
            Ref::Array(a) => {
                ordinary_to_primitive(preferred_type, [value_of, arr_to_string], |m| m(a))
            }
            // https://tc39.es/ecma262/#sec-function.prototype.tostring: the
            // stock `valueOf` answers the function itself, so every hint ends at
            // the function's text, and one without a text is refused.
            Ref::Function(f) => Primitive::String(f.text()),
            _ => {
                unreachable!("`Primitive::try_from` refuses only an object, an array or a function")
            }
        }
    }
}

/// Stage 1 of `nanvm/lib/todo/to-primitive.md`, one test per row: a
/// function's text is refused where it has none, and what does not depend
/// on it keeps its value. Stage 2, `OrdinaryToPrimitive` calling an
/// object's own methods, step by step. Stage 3, a function's text.
#[cfg(test)]
mod tests {
    use super::ToPrimitivePreferredType;
    use crate::vm::Function;
    use crate::vm::test::assert_throws;
    use crate::vm::test::function::{returns, throws};
    use crate::vm::{
        Any, BigInt, Nullish, Number, String, ToAny, ToArray, ToObject, error, primitive::Primitive,
    };

    fn s(v: &str) -> Any {
        String::from_utf8(v).into()
    }

    fn function() -> Any {
        returns(1.0.to_any())
    }

    fn with(props: &[(&str, Any)]) -> Any {
        props
            .iter()
            .map(|(k, v)| (String::from_utf8(k), v.clone()))
            .collect::<Vec<_>>()
            .to_object()
            .to_any()
    }

    /// An own method shadows the stock one, for every caller.
    #[test]
    fn own_method_is_called() {
        let o = || with(&[("toString", returns(s("b")))]);
        assert_eq!(o().to_string(), String::from_utf8("b"));
        assert_eq!(s("a") + o(), s("ab"));
        let o = || with(&[("valueOf", returns(1.0.to_any()))]);
        assert_eq!(o().to_number(), Number::from(1.0));
        assert_eq!(o() + 1.0.to_any(), 2.0.to_any());
        assert_eq!(o().lt(2.0.to_any()), true.to_any());
        let big = with(&[("valueOf", returns(BigInt::from(5i64).to_any()))]);
        assert_eq!(-big, BigInt::from(-5i64).to_any());
    }

    /// `valueOf` first for the `number` hint and for none, `toString` first
    /// for `string`.
    #[test]
    fn hint_picks_the_order() {
        let o = || {
            with(&[
                ("valueOf", returns(1.0.to_any())),
                ("toString", returns(s("t"))),
            ])
        };
        assert_eq!(o().to_string(), String::from_utf8("t"));
        assert_eq!(o().to_number(), Number::from(1.0));
        assert_eq!(o() + s("!"), s("1!"));
    }

    /// A method that is no function is skipped: the stock `toString`
    /// answers after a skipped `valueOf`, and the stock `valueOf` answers
    /// no primitive after a skipped `toString`.
    #[test]
    fn non_function_is_skipped() {
        for value in [s("x"), 1.0.to_any()] {
            let o = || with(&[("valueOf", value.clone())]);
            assert_eq!(o().to_string(), String::from_utf8("[object Object]"));
            assert!(o().to_number().is_nan());
            assert_eq!(o() + s("!"), s("[object Object]!"));
            let o = || with(&[("toString", value.clone())]);
            assert_throws(|| o().to_string(), error::cannot_convert_to_primitive());
            assert_throws(|| o().to_number(), error::cannot_convert_to_primitive());
        }
    }

    /// A method's throw is the conversion's, unchanged, and ends it.
    #[test]
    fn throw_propagates() {
        let o = || {
            with(&[
                ("valueOf", throws(s("boom"))),
                ("toString", returns(s("t"))),
            ])
        };
        assert_throws(|| o().to_number(), s("boom"));
        assert_eq!(o().to_string(), String::from_utf8("t"));
    }

    /// A binary operator converts its left operand first, so with both
    /// throwing, the left one's throw is the result. `>` and `<=` ask `<`
    /// of the swapped operands and still convert the left one first.
    #[test]
    fn left_operand_first() {
        type Op = fn(Any, Any) -> Any;
        let ops: [Op; 16] = [
            |x, y| x + y,
            |x, y| x - y,
            |x, y| x * y,
            |x, y| x / y,
            |x, y| x % y,
            |x, y| x.pow(y),
            |x, y| x & y,
            |x, y| x | y,
            |x, y| x ^ y,
            |x, y| x << y,
            |x, y| x >> y,
            |x, y| x.unsigned_right_shift(y),
            Any::lt,
            Any::gt,
            Any::le,
            Any::ge,
        ];
        let o = |v| with(&[("valueOf", throws(s(v)))]);
        for op in ops {
            assert_throws(|| op(o("left"), o("right")), s("left"));
        }
    }

    /// A result that is not a primitive moves on, unconverted, and if
    /// neither method answers one the conversion throws.
    #[test]
    fn non_primitive_result_moves_on() {
        let inner = || with(&[("toString", returns(s("inner")))]);
        let o = || with(&[("valueOf", returns(inner()))]);
        assert!(o().to_number().is_nan());
        for result in [inner(), [].to_array().to_any(), function()] {
            let o = || {
                with(&[
                    ("valueOf", returns(result.clone())),
                    ("toString", returns(s("2"))),
                ])
            };
            assert_eq!(o().to_number(), Number::from(2.0));
            let o = || with(&[("toString", returns(result.clone()))]);
            assert_throws(|| o().to_string(), error::cannot_convert_to_primitive());
        }
    }

    /// The `string` hint tries `toString` first, and the stock one answers
    /// before a function `valueOf` is reached: `String({ valueOf: f })` is
    /// `"[object Object]"`, while `+{ valueOf: f }` calls `f`.
    #[test]
    fn string_hint_never_reaches_value_of() {
        let o = || with(&[("valueOf", function())]);
        assert_eq!(o().to_string(), String::from_utf8("[object Object]"));
        assert_eq!(o().to_number(), Number::from(1.0));
    }

    /// Any other own property keeps the stock conversion.
    #[test]
    fn plain_object_is_unchanged() {
        let o = || with(&[("a", function())]);
        assert_eq!(o().to_string(), String::from_utf8("[object Object]"));
        assert!(o().to_number().is_nan());
        assert_eq!((o() + s("!")), s("[object Object]!"));
    }

    /// `() => 1` with the text the compiler renders for it.
    fn texted() -> Any {
        Function::static_function(|_, _| 1.0.to_any(), 0, [].to_array(), Some("()=>1")).to_any()
    }

    /// `String(f)`, `f + x`, `f < "z"` and an array holding `f` read the
    /// function's text.
    #[test]
    fn function_text() {
        assert_eq!(texted().to_string(), String::from_utf8("()=>1"));
        assert_eq!(texted() + s("!"), s("()=>1!"));
        assert_eq!(1.0.to_any() + texted(), s("1()=>1"));
        assert_eq!(texted() + texted(), s("()=>1()=>1"));
        assert_eq!(texted().lt(s("z")), true.to_any());
        assert_eq!(s("(").lt(texted()), true.to_any());
        assert_eq!(
            [texted(), 2.0.to_any()].to_array().to_any().to_string(),
            String::from_utf8("()=>1,2")
        );
        assert!([texted()].to_array().to_any().to_number().is_nan());
        // and `NaN` wherever the number does not depend on it
        assert!(texted().to_number().is_nan());
    }

    /// `String(f)` and `f + x` observe the text, which a function without
    /// one does not have.
    #[test]
    fn function_without_text_is_refused() {
        assert_throws(|| function().to_string(), error::function_text());
        assert_throws(|| function() + s("!"), error::function_text());
        assert_throws(|| function() + 1.0.to_any(), error::function_text());
        assert_throws(|| 1.0.to_any() + function(), error::function_text());
        assert_throws(|| function() + function(), error::function_text());
    }

    /// `+f`, `-f`, `f - 1` and `f ^ 6`: `NaN` for every text, so
    /// unchanged.
    #[test]
    fn function_number_is_nan() {
        assert!(function().to_number().is_nan());
        assert!((-function()).is_nan());
        assert!((function() - 1.0.to_any()).is_nan());
        assert_eq!(function() ^ 6.0.to_any(), 6.0.to_any());
    }

    /// `f < "z"` compares the text; `f < 5` and `f < 5n` are `false` for
    /// every text.
    #[test]
    fn function_comparison() {
        assert_throws(|| function().lt(s("z")), error::function_text());
        assert_throws(|| s("z").lt(function()), error::function_text());
        assert_throws(|| function().lt(function()), error::function_text());
        assert_throws(|| function().ge(s("z")), error::function_text());
        let five = || 5.0.to_any();
        let big = || BigInt::from(5i64).to_any();
        // An array's primitive is a string too.
        assert_throws(
            || function().lt([].to_array().to_any()),
            error::function_text(),
        );
        for other in [five(), big(), true.to_any()] {
            assert_eq!(function().lt(other.clone()), false.to_any());
            assert_eq!(other.clone().lt(function()), false.to_any());
            assert_eq!(function().le(other.clone()), false.to_any());
            assert_eq!(function().ge(other), false.to_any());
        }
    }

    /// `x`, an object whose every conversion method throws `"boom"`.
    fn boom() -> Any {
        with(&[
            ("valueOf", throws(s("boom"))),
            ("toString", throws(s("boom"))),
        ])
    }

    /// Each member function that converts an argument reaches the
    /// conversion: with `x` throwing, the call throws `x`'s throw.
    #[test]
    fn member_arguments_are_converted() {
        let arr = || {
            [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
                .to_array()
                .to_any()
        };
        let str = || s("abc");
        let (zero, one) = (|| 0.0.to_any(), || 1.0.to_any());
        let x = boom;
        type Case = (&'static str, Any, &'static str, Vec<Any>);
        let cases: Vec<Case> = vec![
            ("array.at", arr(), "at", vec![x()]),
            ("array.slice start", arr(), "slice", vec![x()]),
            ("array.slice end", arr(), "slice", vec![zero(), x()]),
            ("array.indexOf from", arr(), "indexOf", vec![one(), x()]),
            (
                "array.lastIndexOf from",
                arr(),
                "lastIndexOf",
                vec![one(), x()],
            ),
            ("array.includes from", arr(), "includes", vec![one(), x()]),
            ("array.join", arr(), "join", vec![x()]),
            ("array.toSpliced start", arr(), "toSpliced", vec![x()]),
            (
                "array.toSpliced skip",
                arr(),
                "toSpliced",
                vec![zero(), x()],
            ),
            ("array.with index", arr(), "with", vec![x(), one()]),
            ("array.flat depth", arr(), "flat", vec![x()]),
            ("string.at", str(), "at", vec![x()]),
            ("string.charAt", str(), "charAt", vec![x()]),
            ("string.charCodeAt", str(), "charCodeAt", vec![x()]),
            ("string.codePointAt", str(), "codePointAt", vec![x()]),
            ("string.concat", str(), "concat", vec![x()]),
            ("string.endsWith needle", str(), "endsWith", vec![x()]),
            ("string.endsWith end", str(), "endsWith", vec![s("c"), x()]),
            ("string.startsWith needle", str(), "startsWith", vec![x()]),
            (
                "string.startsWith start",
                str(),
                "startsWith",
                vec![s("a"), x()],
            ),
            ("string.includes needle", str(), "includes", vec![x()]),
            ("string.includes pos", str(), "includes", vec![s("a"), x()]),
            ("string.indexOf needle", str(), "indexOf", vec![x()]),
            ("string.indexOf pos", str(), "indexOf", vec![s("a"), x()]),
            ("string.lastIndexOf needle", str(), "lastIndexOf", vec![x()]),
            (
                "string.lastIndexOf pos",
                str(),
                "lastIndexOf",
                vec![s("a"), x()],
            ),
            ("string.padEnd length", str(), "padEnd", vec![x()]),
            (
                "string.padEnd fill",
                str(),
                "padEnd",
                vec![5.0.to_any(), x()],
            ),
            ("string.padStart length", str(), "padStart", vec![x()]),
            (
                "string.padStart fill",
                str(),
                "padStart",
                vec![5.0.to_any(), x()],
            ),
            ("string.repeat", str(), "repeat", vec![x()]),
            (
                "string.replace pattern",
                str(),
                "replace",
                vec![x(), s("z")],
            ),
            (
                "string.replace replacement",
                str(),
                "replace",
                vec![s("a"), x()],
            ),
            (
                "string.replaceAll pattern",
                str(),
                "replaceAll",
                vec![x(), s("z")],
            ),
            (
                "string.replaceAll replacement",
                str(),
                "replaceAll",
                vec![s("a"), x()],
            ),
            ("string.slice start", str(), "slice", vec![x()]),
            ("string.slice end", str(), "slice", vec![zero(), x()]),
            ("string.substring start", str(), "substring", vec![x()]),
            (
                "string.substring end",
                str(),
                "substring",
                vec![zero(), x()],
            ),
            ("string.split separator", str(), "split", vec![x()]),
            ("string.split limit", str(), "split", vec![s("b"), x()]),
            ("number.toFixed", 1.5.to_any(), "toFixed", vec![x()]),
            (
                "number.toExponential",
                1.5.to_any(),
                "toExponential",
                vec![x()],
            ),
            ("number.toPrecision", 1.5.to_any(), "toPrecision", vec![x()]),
            ("number.toString radix", 1.5.to_any(), "toString", vec![x()]),
            (
                "bigint.toString radix",
                BigInt::from(5i64).to_any(),
                "toString",
                vec![x()],
            ),
        ];
        for (name, recv, method, args) in cases {
            if cfg!(panic = "unwind") {
                assert_eq!(
                    crate::vm::catch_throw(|| call(recv, method, args)),
                    Err(s("boom")),
                    "{name}"
                );
            }
        }
    }

    fn big(n: i64) -> Any {
        BigInt::from(n).to_any()
    }

    fn value_of(v: Any) -> Any {
        with(&[("valueOf", returns(v))])
    }

    fn to_string_of(v: Any) -> Any {
        with(&[("toString", returns(v))])
    }

    /// The members the call reads: `("slice", [1])` is `a.slice(1)`.
    fn call(recv: Any, name: &str, args: Vec<Any>) -> Any {
        recv.view()
            .dot_key(s(name))
            .end_call(crate::vm::runtime().view(), || args.to_array().to_any())
    }

    /// `ToNumeric` keeps a `BigInt` answer of `valueOf`, so the operators
    /// answer a `BigInt` with a `BigInt` and refuse to mix it with a number.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn big_int_value_of_is_numeric() {
        type Op = fn(Any, Any) -> Any;
        let ops: [(&str, Op, i64); 11] = [
            ("+", |x, y| x + y, 8),
            ("-", |x, y| x - y, 4),
            ("*", |x, y| x * y, 12),
            ("/", |x, y| x / y, 3),
            ("%", |x, y| x % y, 0),
            ("**", |x, y| x.pow(y), 36),
            ("&", |x, y| x & y, 2),
            ("|", |x, y| x | y, 6),
            ("^", |x, y| x ^ y, 4),
            ("<<", |x, y| x << y, 24),
            (">>", |x, y| x >> y, 1),
        ];
        for (name, op, expected) in ops {
            assert_eq!(op(value_of(big(6)), big(2)), big(expected), "{name}");
            assert_eq!(op(big(6), value_of(big(2))), big(expected), "{name}");
            if cfg!(panic = "unwind") {
                assert_eq!(
                    crate::vm::catch_throw(|| op(value_of(big(6)), 2.0.to_any())),
                    Err(error::mixed_numeric_operands()),
                    "{name} mixes"
                );
                assert_eq!(
                    crate::vm::catch_throw(|| op(2.0.to_any(), value_of(big(6)))),
                    Err(error::mixed_numeric_operands()),
                    "{name} mixes"
                );
            }
        }
        assert_throws(
            || value_of(big(6)).unsigned_right_shift(big(1)),
            error::bigint_unsigned_right_shift(),
        );
        assert_eq!(value_of(big(1)).bitwise_not(), big(-2));
        // `~(2^1048576 - 1)` is `-2^1048576`: one word past the size limit.
        let half = big(1) << big(1_048_575);
        let ones = half.clone() + (half - big(1));
        assert_throws(|| ones.bitwise_not(), error::bigint_too_large());
        assert_eq!(-value_of(big(5)), big(-5));
        // `ToNumber` has no `BigInt`: unary `+` refuses it, `ToNumeric` keeps it.
        assert_throws(|| value_of(big(1)).to_number(), error::bigint_to_number());
        assert_throws(|| value_of(big(1)).unary_plus(), error::bigint_to_number());
        // A `toString` answering a number string is a number, never a `BigInt`.
        assert_throws(
            || big(1) * to_string_of(s("2")),
            error::mixed_numeric_operands(),
        );
        assert_eq!(to_string_of(s("2")) * 3.0.to_any(), 6.0.to_any());
        // `+` with a string concatenates the `BigInt`'s digits.
        assert_eq!(value_of(big(1)) + s("a"), s("1a"));
        assert_eq!(s("a") + value_of(big(-1)), s("a-1"));
    }

    /// `+` has no hint: an object with only a `toString` falls through the
    /// stock `valueOf`, and a primitive string on either side wins.
    #[test]
    fn plus_without_a_hint() {
        assert_eq!(to_string_of(s("x")) + 1.0.to_any(), s("x1"));
        assert_eq!(1.0.to_any() + to_string_of(s("x")), s("1x"));
        assert_eq!(to_string_of(s("2")) + 1.0.to_any(), s("21"));
        assert_eq!(value_of(s("a")) + 1.0.to_any(), s("a1"));
        assert_eq!(value_of(1.0.to_any()) + to_string_of(s("t")), s("1t"));
        assert_eq!(
            value_of(1.0.to_any()) + value_of(2.0.to_any()),
            3.0.to_any()
        );
        assert_eq!(value_of(true.to_any()) + 1.0.to_any(), 2.0.to_any());
        assert_eq!(
            value_of(Nullish::Null.to_any()) + 1.0.to_any(),
            1.0.to_any()
        );
        assert!(
            (value_of(Any::undefined()) + 1.0.to_any())
                .to_number()
                .is_nan()
        );
        // Both operands convert before either answer is used.
        let t = |v| with(&[("toString", throws(s(v)))]);
        assert_throws(|| t("a") + t("b"), s("a"));
        assert_throws(|| 1.0.to_any() + t("b"), s("b"));
    }

    /// Every primitive an own method may answer, through `ToString` and
    /// `ToNumber`.
    #[test]
    fn every_primitive_result() {
        let cases: [(Any, &str, Option<f64>); 7] = [
            (Nullish::Null.to_any(), "null", Some(0.0)),
            (Any::undefined(), "undefined", None),
            (true.to_any(), "true", Some(1.0)),
            (s("7"), "7", Some(7.0)),
            (s(""), "", Some(0.0)),
            (2.5.to_any(), "2.5", Some(2.5)),
            ((-0.0).to_any(), "0", Some(-0.0)),
        ];
        for (v, text, number) in cases {
            assert_eq!(to_string_of(v.clone()).to_string(), String::from_utf8(text));
            assert_eq!(
                value_of(v.clone()).to_string(),
                String::from_utf8("[object Object]")
            );
            let n = value_of(v.clone()).to_number();
            match number {
                Some(x) => assert_eq!(f64::from(n).to_bits(), x.to_bits(), "{text}"),
                None => assert!(n.is_nan()),
            }
            // The result is the primitive itself, whichever method answers it.
            let n = f64::from(to_string_of(v).to_number());
            assert_eq!(n.to_bits(), number.unwrap_or(f64::NAN).to_bits(), "{text}");
        }
        assert_eq!(to_string_of(big(5)).to_string(), String::from_utf8("5"));
        assert_eq!(to_string_of(s("-3")).to_number(), Number::from(-3.0));
        assert_eq!(-value_of(s("3")), (-3.0).to_any());
        assert!(value_of(s("5n")).to_number().is_nan());
    }

    /// The caller picks the hint. With `valueOf` answering `5` and `toString`
    /// answering `"1"`, a `number` hint reads `5` and a `string` hint `"1"`.
    #[test]
    fn hint_per_caller() {
        let o = || {
            with(&[
                ("valueOf", returns(5.0.to_any())),
                ("toString", returns(s("1"))),
            ])
        };
        // `number`: `ToNumber`, `ToNumeric` and the relational operators.
        assert_eq!(o().to_number(), Number::from(5.0));
        assert_eq!(o() - 0.0.to_any(), 5.0.to_any());
        assert_eq!(o().lt(2.0.to_any()), false.to_any());
        assert_eq!(o().ge(2.0.to_any()), true.to_any());
        assert_eq!(2.0.to_any().gt(o()), false.to_any());
        assert_eq!(2.0.to_any().le(o()), true.to_any());
        // none, which is `number` as well.
        assert_eq!(o() + 0.0.to_any(), 5.0.to_any());
        // `string`: `ToString`, so a string method's argument and a joined element.
        assert_eq!(o().to_string(), String::from_utf8("1"));
        assert_eq!(call(s("a1b"), "indexOf", vec![o()]), 1.0.to_any());
        assert_eq!(
            call([o(), o()].to_array().to_any(), "join", vec![]),
            s("1,1")
        );
        assert_eq!(
            call([1.0.to_any()].to_array().to_any(), "join", vec![o()]),
            s("1")
        );
        // The public entry point: no hint is `number`.
        let hint = |h| match o().to_primitive(h) {
            Primitive::Number(n) => format!("n{}", f64::from(n)),
            Primitive::String(t) => format!("s{}", std::string::String::from(t)),
            _ => unreachable!(),
        };
        assert_eq!(hint(None), "n5");
        assert_eq!(hint(Some(ToPrimitivePreferredType::Number)), "n5");
        assert_eq!(hint(Some(ToPrimitivePreferredType::String)), "s1");
    }

    /// The relational operators with objects: both operands convert with the
    /// `number` hint, then strings compare as strings, `BigInt` against a
    /// number exactly, and `NaN` makes all four `false`.
    #[test]
    fn relational_with_objects() {
        let two = || value_of(2.0.to_any());
        assert_eq!(value_of(1.0.to_any()).lt(two()), true.to_any());
        assert_eq!(two().gt(value_of(1.0.to_any())), true.to_any());
        assert_eq!(two().le(two()), true.to_any());
        assert_eq!(two().ge(two()), true.to_any());
        assert_eq!(two().lt(two()), false.to_any());
        // `toString` answers a string, so `"b" < "c"` is a string comparison:
        // `"10" < "9"`, though `10 > 9`.
        assert_eq!(to_string_of(s("b")).lt(s("c")), true.to_any());
        assert_eq!(
            to_string_of(s("10")).lt(to_string_of(s("9"))),
            true.to_any()
        );
        assert_eq!(value_of(s("10")).lt(9.0.to_any()), false.to_any());
        assert_eq!(big(1).lt(two()), true.to_any());
        assert_eq!(value_of(big(3)).gt(2.0.to_any()), true.to_any());
        assert_eq!(value_of(big(3)).ge(value_of(big(3))), true.to_any());
        // `NaN`, and a string no `BigInt` reads, answer `false` for all four.
        for nan in [value_of(Number::NAN.to_any()), value_of(s("x"))] {
            for r in [
                nan.clone().lt(1.0.to_any()),
                nan.clone().gt(1.0.to_any()),
                nan.clone().le(1.0.to_any()),
                nan.clone().ge(1.0.to_any()),
                1.0.to_any().lt(nan.clone()),
                1.0.to_any().ge(nan.clone()),
            ] {
                assert_eq!(r, false.to_any());
            }
        }
        assert_eq!(value_of(s("x")).lt(big(1)), false.to_any());
        assert_eq!(value_of(s("x")).ge(big(1)), false.to_any());
        // A throw is the operator's, from either side.
        let t = |v| with(&[("valueOf", throws(s(v)))]);
        assert_throws(|| t("l").lt(1.0.to_any()), s("l"));
        assert_throws(|| 1.0.to_any().lt(t("r")), s("r"));
        assert_throws(|| 1.0.to_any().ge(t("r")), s("r"));
    }

    /// An array converts through its elements with the `string` hint, so an
    /// element's `toString` counts, its `valueOf` does not, and a throw
    /// reaches every operator.
    #[test]
    fn array_elements_are_converted() {
        let arr = |items: Vec<Any>| items.to_array().to_any();
        assert_eq!(
            arr(vec![to_string_of(s("x")), 1.0.to_any()]).to_string(),
            String::from_utf8("x,1")
        );
        assert_eq!(
            arr(vec![value_of(1.0.to_any())]).to_string(),
            String::from_utf8("[object Object]")
        );
        assert_eq!(arr(vec![to_string_of(s("x"))]) + 1.0.to_any(), s("x1"));
        assert_eq!(-arr(vec![to_string_of(s("5"))]), (-5.0).to_any());
        assert_eq!(
            arr(vec![to_string_of(s("5"))]).to_number(),
            Number::from(5.0)
        );
        assert!(arr(vec![value_of(5.0.to_any())]).to_number().is_nan());
        assert_eq!(
            arr(vec![to_string_of(s("1"))]).lt(arr(vec![to_string_of(s("2"))])),
            true.to_any()
        );
        let nested = arr(vec![arr(vec![
            to_string_of(s("n")),
            Nullish::Null.to_any(),
        ])]);
        assert_eq!(nested.to_string(), String::from_utf8("n,"));
        assert_throws(|| arr(vec![1.0.to_any(), boom()]).to_string(), s("boom"));
        assert_throws(|| arr(vec![arr(vec![boom()])]).to_number(), s("boom"));
        assert_throws(|| arr(vec![boom()]) + 1.0.to_any(), s("boom"));
        assert_throws(|| 1.0.to_any() - arr(vec![boom()]), s("boom"));
        assert_throws(|| -arr(vec![boom()]), s("boom"));
        assert_throws(|| arr(vec![boom()]).lt(1.0.to_any()), s("boom"));
        // An element's result that is no primitive is refused.
        assert_throws(
            || arr(vec![to_string_of(arr(vec![]))]).to_string(),
            error::cannot_convert_to_primitive(),
        );
    }

    /// What needs no primitive never converts: a throwing object is only
    /// refused where `ToPrimitive` is asked.
    #[test]
    fn no_conversion_where_none_is_asked() {
        let o = boom;
        assert!(o().view().to_boolean());
        assert_eq!(!o(), false.to_any());
        assert_eq!(o().view().typeof_(), s("object"));
        assert_eq!(o().logical_and(|| 1.0.to_any()), 1.0.to_any());
        let value = o();
        assert_eq!(value.clone().logical_or(|| 1.0.to_any()), value);
        // an absent entry reads as `undefined`
        assert_eq!(o().entry(s("a")), Any::undefined());
        // `===` compares by identity.
        let x = o();
        assert!(x == x.clone());
        assert!(o() != o());
        // An own method is read, never called, by a member access.
        let method = throws(s("boom"));
        let m = with(&[("toString", method.clone())]);
        assert_eq!(m.view().dot_key(s("toString")).end(), method);
    }

    /// An own method gets no arguments, and the conversion calls it once per
    /// method it reaches.
    #[test]
    fn method_gets_no_arguments() {
        let arity = Function::static_function(
            |_, args| Number::from(args.len() as f64).to_any(),
            0,
            [].to_array(),
            None,
        )
        .to_any();
        assert_eq!(
            with(&[("valueOf", arity.clone())]).to_number(),
            Number::from(0.0)
        );
        assert_eq!(
            with(&[("toString", arity)]).to_string(),
            String::from_utf8("0")
        );
    }

    /// Whatever else an own `toString` or `valueOf` holds is skipped, an
    /// object, an array or a nullish value included.
    #[test]
    fn every_non_function_is_skipped() {
        let others = [
            Nullish::Null.to_any(),
            Any::undefined(),
            true.to_any(),
            big(1),
            [].to_array().to_any(),
            with(&[]),
        ];
        for v in others {
            let o = || with(&[("valueOf", v.clone())]);
            assert_eq!(o().to_string(), String::from_utf8("[object Object]"));
            assert!(o().to_number().is_nan());
            let o = || with(&[("toString", v.clone())]);
            assert_throws(|| o().to_string(), error::cannot_convert_to_primitive());
            assert_throws(|| o() + 1.0.to_any(), error::cannot_convert_to_primitive());
            // `valueOf` is still reached first, and answers.
            let o = || with(&[("toString", v.clone()), ("valueOf", returns(4.0.to_any()))]);
            assert_eq!(o().to_number(), Number::from(4.0));
            // The `string` hint skips it too, and `valueOf` answers.
            assert_eq!(o().to_string(), String::from_utf8("4"));
        }
    }

    /// A method's result is never converted, even a function that has a
    /// text, and the next method's throw is the conversion's.
    #[test]
    fn result_is_not_converted() {
        for result in [texted(), with(&[("toString", returns(s("a")))])] {
            let o = || with(&[("toString", returns(result.clone()))]);
            assert_throws(|| o().to_string(), error::cannot_convert_to_primitive());
            assert_throws(|| o().to_number(), error::cannot_convert_to_primitive());
            let o = || {
                with(&[
                    ("valueOf", returns(result.clone())),
                    ("toString", throws(s("t"))),
                ])
            };
            assert_throws(|| o().to_number(), s("t"));
            assert_throws(|| o().to_string(), s("t"));
        }
        let o = with(&[
            ("valueOf", returns(with(&[]))),
            ("toString", returns(with(&[]))),
        ]);
        assert_throws(
            || o.clone().to_number(),
            error::cannot_convert_to_primitive(),
        );
        assert_throws(|| o + 1.0.to_any(), error::cannot_convert_to_primitive());
    }

    /// A conversion whose result is discarded still runs the methods, so
    /// their throws, and their non-primitive results, are the call's.
    #[test]
    fn discarded_conversion_still_throws() {
        let empty = || [].to_array().to_any();
        assert_throws(|| call(empty(), "join", vec![boom()]), s("boom"));
        assert_throws(
            || call(empty(), "join", vec![to_string_of(with(&[]))]),
            error::cannot_convert_to_primitive(),
        );
        assert_throws(
            || call(empty(), "join", vec![[boom()].to_array().to_any()]),
            s("boom"),
        );
        assert_eq!(call(empty(), "join", vec![function()]), s(""));
        assert_eq!(
            call(s("a"), "split", vec![to_string_of(s("a")), 0.0.to_any()]).to_string(),
            String::from_utf8("")
        );
        assert_throws(
            || call(s("a"), "split", vec![boom(), 0.0.to_any()]),
            s("boom"),
        );
        // The limit converts before the separator, as `split` does.
        let t = |v| with(&[("valueOf", throws(s(v)))]);
        assert_throws(
            || call(s("a"), "split", vec![t("sep"), t("limit")]),
            s("limit"),
        );
    }

    /// The converted value, not only the conversion, reaches the member.
    #[test]
    fn member_arguments_use_the_value() {
        let abc = || s("abc");
        let one = || value_of(1.0.to_any());
        let text = Any::to_string;
        let arr = || {
            [1.0.to_any(), 2.0.to_any(), 3.0.to_any()]
                .to_array()
                .to_any()
        };
        assert_eq!(
            text(call(abc(), "charAt", vec![one()])),
            String::from_utf8("b")
        );
        assert_eq!(
            text(call(abc(), "slice", vec![one()])),
            String::from_utf8("bc")
        );
        assert_eq!(
            text(call(abc(), "repeat", vec![value_of(2.0.to_any())])),
            String::from_utf8("abcabc")
        );
        assert_eq!(
            text(call(
                abc(),
                "padStart",
                vec![value_of(5.0.to_any()), to_string_of(s("-"))]
            )),
            String::from_utf8("--abc")
        );
        assert_eq!(
            text(call(abc(), "concat", vec![to_string_of(s("d"))])),
            String::from_utf8("abcd")
        );
        assert_eq!(
            call(abc(), "indexOf", vec![to_string_of(s("c"))]),
            2.0.to_any()
        );
        assert_eq!(
            call(abc(), "startsWith", vec![to_string_of(s("b")), one()]),
            true.to_any()
        );
        assert_eq!(
            call(arr(), "at", vec![value_of((-1.0).to_any())]),
            3.0.to_any()
        );
        assert_eq!(
            call(arr(), "indexOf", vec![2.0.to_any(), one()]),
            1.0.to_any()
        );
        assert_eq!(
            text(call(arr(), "join", vec![to_string_of(s("+"))])),
            String::from_utf8("1+2+3")
        );
        assert_eq!(
            text(call(1.5.to_any(), "toFixed", vec![one()])),
            String::from_utf8("1.5")
        );
        assert_eq!(
            text(call(
                255.0.to_any(),
                "toString",
                vec![value_of(16.0.to_any())]
            )),
            String::from_utf8("ff")
        );
    }
}
