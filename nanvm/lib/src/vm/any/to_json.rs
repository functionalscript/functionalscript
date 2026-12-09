use core::{
    fmt::{self, Display, Formatter, Write},
    mem,
};

use crate::vm::{
    Any, Array, BigInt, Function, Number, Object, OwnEntries, String, dispatch::Dispatch,
    nullish::Nullish, string_coercion::number_to_string,
};

/// An `Any` shape [`Any::to_json`] does not (yet) know how to render.
///
/// Scoped deliberately: arrays and objects recurse (see [`Any::to_json`]),
/// so every remaining gap here bottoms out at a scalar with no direct JSON
/// counterpart — `mvp-roadmap.md`'s open question 2 ("does the MVP print DJS
/// for those, or report an error?") is left for later, so this reports an
/// error rather than guessing at a representation.
///
/// `to_json` itself is hand-written Rust standing in for FJS-compiled
/// logic — see `nanvm/lib/todo/to-json-fjs-migration.md` for the plan to
/// retire it once `fjs compile` can reach
/// `fjs/media/json/serializer/module.f.js`.
#[derive(Debug, PartialEq)]
pub enum JsonError {
    Undefined,
    NonFiniteNumber(Number),
    BigInt,
    Function,
}

/// `String(v)` for the three numbers `NonFiniteNumber` can hold — the
/// spellings `Number::toString` gives them, needing no VM to build.
fn non_finite_spelling(v: Number) -> &'static str {
    if v.is_nan() {
        "NaN"
    } else if v > 0.into() {
        "Infinity"
    } else {
        "-Infinity"
    }
}

impl Display for JsonError {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        match self {
            JsonError::Undefined => write!(f, "`undefined` has no JSON representation"),
            JsonError::NonFiniteNumber(v) => {
                write!(f, "{} has no JSON representation", non_finite_spelling(*v))
            }
            JsonError::BigInt => write!(f, "a BigInt has no JSON representation"),
            JsonError::Function => write!(f, "a function has no JSON representation"),
        }
    }
}

/// Renders `v` as a JSON string literal, quotes and escapes included.
///
/// Shared by [`ToJson::string`] and object-key serialization
/// ([`Any::to_json`]): a key is itself a `String` and needs exactly the
/// same escaping a string *value* does.
fn json_string(v: String) -> std::string::String {
    let mut out = std::string::String::from("\"");
    for r in char::decode_utf16(v) {
        match r {
            Ok('"') => out.push_str("\\\""),
            Ok('\\') => out.push_str("\\\\"),
            Ok('\u{8}') => out.push_str("\\b"),
            Ok('\u{c}') => out.push_str("\\f"),
            Ok('\n') => out.push_str("\\n"),
            Ok('\r') => out.push_str("\\r"),
            Ok('\t') => out.push_str("\\t"),
            Ok(c) if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            Ok(c) => out.push(c),
            // A lone UTF-16 surrogate has no Unicode text representation,
            // but well-formed JSON stringification (ES2019) still emits
            // it as its own `\uXXXX` escape rather than refusing the
            // whole string — the same convention this repository's own
            // JSON serializer follows
            // (`fjs/media/json/serializer/module.f.js`).
            Err(e) => {
                let _ = write!(out, "\\u{:04x}", e.unpaired_surrogate());
            }
        }
    }
    out.push('"');
    out
}

struct ToJson;

impl Dispatch for ToJson {
    type Result = Result<std::string::String, JsonError>;

    fn nullish(self, v: Nullish) -> Self::Result {
        match v {
            Nullish::Null => Ok("null".into()),
            Nullish::Undefined => Err(JsonError::Undefined),
        }
    }

    fn bool(self, v: bool) -> Self::Result {
        Ok(if v { "true" } else { "false" }.into())
    }

    fn number(self, v: Number) -> Self::Result {
        if !v.is_finite() {
            return Err(JsonError::NonFiniteNumber(v));
        }
        // `number_to_string` (`string_coercion.rs`) is `Number::toString`
        // proper: correct exponential-notation switching and the `-0` ->
        // `"0"` case, not Rust's `f64::to_string()` (which never switches to
        // exponential notation, so e.g. `1e21` would come out as a 22-digit
        // plain integer instead of `"1e+21"`). `v` is already known finite
        // above, so the `NaN`/`Infinity` spellings that function also
        // produces never surface here.
        Ok(number_to_string(v).into())
    }

    fn string(self, v: String) -> Self::Result {
        Ok(json_string(v))
    }

    fn bigint(self, _: BigInt) -> Self::Result {
        Err(JsonError::BigInt)
    }

    /// Containers are walked by [`Any::to_json`]'s own stack, never here.
    fn object(self, _: Object) -> Self::Result {
        unreachable!("an object is walked by `to_json`'s stack")
    }

    fn array(self, _: Array) -> Self::Result {
        unreachable!("an array is walked by `to_json`'s stack")
    }

    fn function(self, _: Function) -> Self::Result {
        Err(JsonError::Function)
    }
}

/// A container being written: what is left of it, and whether a comma is due
/// before the next item.
enum Open {
    Array(<Array as IntoIterator>::IntoIter, bool),
    Object(OwnEntries, bool),
}

impl Any {
    /// An `Any` -> JSON serializer covering everything with a direct JSON
    /// counterpart: numbers, strings, booleans, `null`, and arrays/objects
    /// recursed into. See [`JsonError`] for what's deliberately unhandled.
    ///
    /// The containers being written are a stack on the heap and the text goes
    /// into one buffer, so traversal does not recurse with nesting and does not
    /// copy each container's text into its parent's buffer.
    ///
    /// Consuming a sole-owned
    /// deeply nested value can overflow the stack when its containers are
    /// released, including on an error. See `nanvm/lib/todo/array-deep-nesting.md`.
    ///
    /// An object's entries are its own, in `[[OwnPropertyKeys]]` order, each
    /// key once with its last value: the view `JSON.stringify` and an object
    /// spread both read ([`Object::own_entries`]).
    pub fn to_json(self) -> Result<std::string::String, JsonError> {
        let mut out = std::string::String::new();
        let mut stack: Vec<Open> = Vec::new();
        let mut value = Some(self);
        loop {
            if let Some(v) = value.take() {
                match v {
                    Any::Array(a) => {
                        out.push('[');
                        stack.push(Open::Array(a.into_iter(), false));
                    }
                    Any::Object(o) => {
                        out.push('{');
                        stack.push(Open::Object(o.into_own_entries(), false));
                    }
                    scalar => out.push_str(&scalar.dispatch(ToJson)?),
                }
            }
            match stack.last_mut() {
                None => return Ok(out),
                Some(Open::Array(items, comma)) => match items.next() {
                    Some(item) => {
                        if mem::replace(comma, true) {
                            out.push(',');
                        }
                        value = Some(item);
                    }
                    None => {
                        out.push(']');
                        stack.pop();
                    }
                },
                Some(Open::Object(entries, comma)) => match entries.next() {
                    Some((key, item)) => {
                        if mem::replace(comma, true) {
                            out.push(',');
                        }
                        out.push_str(&json_string(key));
                        out.push(':');
                        value = Some(item);
                    }
                    None => {
                        out.push('}');
                        stack.pop();
                    }
                },
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Function, Nullish, String, ToAny, ToArray, ToObject, ToString};

    fn s(v: &str) -> Any {
        String::from_utf8(v).to_any()
    }

    #[test]
    fn number() {
        assert_eq!(42.0.to_any().to_json(), Ok("42".into()));
        assert_eq!((-1.5).to_any().to_json(), Ok("-1.5".into()));
    }

    #[test]
    fn negative_zero_renders_as_zero() {
        // ECMAScript's `Number::toString(-0)` (and so `JSON.stringify(-0)`)
        // is `"0"`, not `"-0"` — handled by `number_to_string`.
        assert_eq!((-0.0).to_any().to_json(), Ok("0".into()));
    }

    #[test]
    fn large_and_small_magnitudes_use_exponential_notation() {
        // `f64::to_string()` never switches to exponential notation, but
        // `JSON.stringify` (via `Number::toString`) does; `number_to_string`
        // (`string_coercion.rs`) gets this right, so `to_json` inherits it.
        assert_eq!(1e21.to_any().to_json(), Ok("1e+21".into()));
        assert_eq!(1e-7.to_any().to_json(), Ok("1e-7".into()));
    }

    #[test]
    fn non_finite_number_errors() {
        // `NaN != NaN`, so this checks the variant by pattern rather than
        // `assert_eq!` against a `JsonError::NonFiniteNumber(Number::NAN)`.
        assert!(matches!(
            f64::NAN.to_any().to_json(),
            Err(super::JsonError::NonFiniteNumber(v)) if v.is_nan()
        ));
        assert_eq!(
            f64::INFINITY.to_any().to_json(),
            Err(super::JsonError::NonFiniteNumber(f64::INFINITY.into()))
        );
    }

    /// The error spells its number as JavaScript's `String(v)` would.
    #[test]
    fn non_finite_number_error_message() {
        let message = |v: f64| format!("{}", v.to_any().to_json().unwrap_err());
        assert_eq!(message(f64::NAN), "NaN has no JSON representation");
        assert_eq!(
            message(f64::INFINITY),
            "Infinity has no JSON representation"
        );
        assert_eq!(
            message(f64::NEG_INFINITY),
            "-Infinity has no JSON representation"
        );
    }

    #[test]
    fn string() {
        assert_eq!(s("hello").to_json(), Ok(r#""hello""#.into()));
        assert_eq!(s("a\"b\\c\nd").to_json(), Ok(r#""a\"b\\c\nd""#.into()));
    }

    #[test]
    fn backspace_and_form_feed_use_short_escapes() {
        // `JSON.stringify` spells U+0008/U+000C as the two-character `\b`/
        // `\f`, not the generic four-hex-digit `\u0008`/`\u000c` form.
        assert_eq!(s("\u{8}").to_json(), Ok(r#""\b""#.into()));
        assert_eq!(s("\u{c}").to_json(), Ok(r#""\f""#.into()));
    }

    #[test]
    fn unpaired_surrogate_is_escaped_not_an_error() {
        let lone_high_surrogate: String = [0xd800u16].to_string();
        assert_eq!(
            lone_high_surrogate.to_any().to_json(),
            Ok(r#""\ud800""#.into())
        );
    }

    #[test]
    fn bigint_errors() {
        let bi: crate::vm::BigInt = 123u64.into();
        assert_eq!(bi.to_any().to_json(), Err(super::JsonError::BigInt));
    }

    #[test]
    fn empty_array() {
        let a = [].to_array();
        assert_eq!(a.to_any().to_json(), Ok("[]".into()));
    }

    #[test]
    fn array_of_scalars() {
        let a: crate::vm::Array = [1.0.to_any(), true.to_any(), s("x")].to_array();
        assert_eq!(a.to_any().to_json(), Ok(r#"[1,true,"x"]"#.into()));
    }

    #[test]
    fn nested_arrays() {
        let inner: crate::vm::Array = [1.0.to_any()].to_array();
        let outer: crate::vm::Array = [inner.to_any(), 2.0.to_any()].to_array();
        assert_eq!(outer.to_any().to_json(), Ok("[[1],2]".into()));
    }

    #[test]
    fn array_element_error_propagates_as_the_scalar_it_is() {
        // The element that can't serialize is what's reported, never a
        // generic "array" refusal — arrays themselves can no longer be the
        // *reason* a serialization fails now that they recurse.
        let a: crate::vm::Array = [1.0.to_any(), Any::undefined()].to_array();
        assert_eq!(a.to_any().to_json(), Err(super::JsonError::Undefined));
    }

    #[test]
    fn empty_object() {
        let o = [].to_object();
        assert_eq!(o.to_any().to_json(), Ok("{}".into()));
    }

    #[test]
    fn object_of_scalars() {
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("a"), 1.0.to_any()),
            (crate::vm::String::from_utf8("b"), s("two")),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"a":1,"b":"two"}"#.into()));
    }

    #[test]
    fn nested_objects() {
        let inner: crate::vm::Object =
            [(crate::vm::String::from_utf8("x"), 1.0.to_any())].to_object();
        let outer: crate::vm::Object =
            [(crate::vm::String::from_utf8("a"), inner.to_any())].to_object();
        assert_eq!(outer.to_any().to_json(), Ok(r#"{"a":{"x":1}}"#.into()));
    }

    #[test]
    fn duplicate_key_keeps_last_value_at_first_position() {
        // `JSON.stringify({ a: 1, b: 2, a: 3 })` is `'{"a":3,"b":2}'`: the
        // later `a` wins the value, but the member list still shows `a`
        // first, since that's where it was first declared.
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("a"), 1.0.to_any()),
            (crate::vm::String::from_utf8("b"), 2.0.to_any()),
            (crate::vm::String::from_utf8("a"), 3.0.to_any()),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"a":3,"b":2}"#.into()));
    }

    #[test]
    fn object_member_error_propagates_as_the_scalar_it_is() {
        let o: crate::vm::Object =
            [(crate::vm::String::from_utf8("a"), Any::undefined())].to_object();
        assert_eq!(o.to_any().to_json(), Err(super::JsonError::Undefined));
    }

    #[test]
    fn integer_like_keys_sort_ascending_ahead_of_other_keys() {
        // `JSON.stringify({ a: 0, 2: 2, 1: 1 })` is `'{"1":1,"2":2,"a":0}'`:
        // array-index keys first, ascending, regardless of where they were
        // written; `a` keeps its insertion position among the rest.
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("a"), 0.0.to_any()),
            (crate::vm::String::from_utf8("2"), 2.0.to_any()),
            (crate::vm::String::from_utf8("1"), 1.0.to_any()),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"1":1,"2":2,"a":0}"#.into()));
    }

    #[test]
    fn integer_like_keys_sort_numerically_not_lexicographically() {
        // `"10"` sorts after `"2"` by value, the opposite of string order.
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("10"), s("b")),
            (crate::vm::String::from_utf8("2"), s("a")),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"2":"a","10":"b"}"#.into()));
    }

    #[test]
    fn zero_key_sorts_first() {
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("b"), 1.0.to_any()),
            (crate::vm::String::from_utf8("0"), 2.0.to_any()),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"0":2,"b":1}"#.into()));
    }

    #[test]
    fn duplicate_integer_like_key_keeps_last_value_sorted_by_number() {
        // Dedup (last-write-wins) happens before the array-index sort, so a
        // repeated key's *value* is the last one written, but its *position*
        // among the other array-index keys is by number, not by either
        // occurrence's insertion order.
        let o: crate::vm::Object = [
            (crate::vm::String::from_utf8("1"), s("a")),
            (crate::vm::String::from_utf8("0"), s("x")),
            (crate::vm::String::from_utf8("1"), s("b")),
        ]
        .to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"0":"x","1":"b"}"#.into()));
    }

    #[test]
    fn leading_zero_key_is_not_integer_like() {
        // `"01"`'s canonical form is `"1"`, not itself — `ToUint32("01")` is
        // `1`, but `ToString(1)` is `"1"` ≠ `"01"`, so `JSON.stringify`
        // treats it as an ordinary insertion-order key, not an array index.
        let o: crate::vm::Object = [(crate::vm::String::from_utf8("01"), s("a"))].to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"01":"a"}"#.into()));
    }

    #[test]
    fn max_uint32_key_is_not_integer_like() {
        // `2^32 - 1` (`4294967295`) is the one `ToUint32` value ECMAScript's
        // own array-index definition excludes.
        let o: crate::vm::Object =
            [(crate::vm::String::from_utf8("4294967295"), s("a"))].to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"4294967295":"a"}"#.into()));
    }

    #[test]
    fn overflowing_digit_string_key_is_not_integer_like() {
        let o: crate::vm::Object =
            [(crate::vm::String::from_utf8("99999999999"), s("a"))].to_object();
        assert_eq!(o.to_any().to_json(), Ok(r#"{"99999999999":"a"}"#.into()));
    }

    #[test]
    fn integer_like_key_nested_in_an_array_serializes() {
        let o: crate::vm::Object = [(crate::vm::String::from_utf8("0"), 1.0.to_any())].to_object();
        let a: crate::vm::Array = [o.to_any()].to_array();
        assert_eq!(a.to_any().to_json(), Ok(r#"[{"0":1}]"#.into()));
    }

    #[test]
    fn function_errors() {
        let f: Function =
            Function::static_function(|_, _| Ok(Any::undefined()), 0, [].to_array(), None);
        assert_eq!(f.to_any().to_json(), Err(super::JsonError::Function));
    }

    #[test]
    fn a_static_object_stops_loading_at_the_first_failed_property() {
        use crate::vm::{Object, StaticAny, StaticObject, ascii, static_value::descriptor_loads};

        static OBJECT: StaticObject = StaticObject(&[
            (&unsafe { ascii("later") }, StaticAny::Boolean(true)),
            (
                &crate::vm::known_strings::ZERO,
                StaticAny::Nullish(Nullish::Undefined),
            ),
        ]);
        let before = descriptor_loads();
        let json = Any::from(Object::from_static(&OBJECT)).to_json();
        assert_eq!(json, Err(super::JsonError::Undefined));
        assert_eq!(descriptor_loads(), before + 1);
    }

    #[test]
    fn boolean() {
        assert_eq!(true.to_any().to_json(), Ok("true".into()));
        assert_eq!(false.to_any().to_json(), Ok("false".into()));
    }

    #[test]
    fn null_and_undefined() {
        assert_eq!(Nullish::Null.to_any().to_json(), Ok("null".into()));
        assert_eq!(Any::undefined().to_json(), Err(super::JsonError::Undefined));
    }

    /// A value nested far past the stack is written, in one buffer: a text as
    /// long as the nesting is deep, which a recursion that copied each level's
    /// text into its parent's would take quadratic time to write.
    #[test]
    fn writes_a_deeply_nested_value() {
        use crate::vm::test::deep::{DEPTH, leak, nested_arrays, nested_objects, small_stack};
        small_stack(|| {
            let arrays = nested_arrays(DEPTH, Nullish::Null.to_any());
            leak(arrays.clone());
            assert_eq!(
                arrays.clone().to_json(),
                Ok(format!("{}null{}", "[".repeat(DEPTH), "]".repeat(DEPTH)))
            );
            let objects = nested_objects(DEPTH, Nullish::Null.to_any());
            leak(objects.clone());
            assert_eq!(
                objects.clone().to_json(),
                Ok(format!(
                    "{}null{}",
                    r#"{"a":"#.repeat(DEPTH),
                    "}".repeat(DEPTH)
                ))
            );
        });
    }

    /// A refusal deep inside is the first one in document order, as before.
    #[test]
    fn a_deep_refusal_is_reported() {
        use crate::vm::test::deep::{DEPTH, leak, nested_arrays, small_stack};
        small_stack(|| {
            let a = nested_arrays(DEPTH, Any::undefined());
            leak(a.clone());
            assert_eq!(a.clone().to_json(), Err(super::JsonError::Undefined));
        });
    }

    /// Commas fall between siblings only, whatever the nesting.
    #[test]
    fn commas_between_siblings_in_nested_containers() {
        let inner: crate::vm::Any = [s("x"), s("y")].to_array().to_any();
        let o: crate::vm::Any = [
            (crate::vm::String::from_utf8("a"), inner.clone()),
            (crate::vm::String::from_utf8("b"), [].to_array().to_any()),
            (
                crate::vm::String::from_utf8("c"),
                [inner, s("z")].to_array().to_any(),
            ),
        ]
        .to_object()
        .to_any();
        assert_eq!(
            o.to_json(),
            Ok(r#"{"a":["x","y"],"b":[],"c":[["x","y"],"z"]}"#.into())
        );
    }
}
