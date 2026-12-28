#![doc = include_str!("README.md")]

mod array;
mod ref_map;

pub use array::{
    array_map_body, array_reduce_body, array_reduce_right_body, call_try_fold, try_fold_body,
};
pub use ref_map::{ref_map, ref_map_with_text};

use crate::{
    common::sized_index::SizedIndex,
    sign::Sign,
    vm::{
        Any, BigInt, Function, IteratorRecord, Number, String, ToAny, ToArray, ToObject, ToString,
        ViewAny, ViewArray, ViewString, error, iterator_record::next_code_point,
        object_spread::index_key, throw,
    },
};

/// `v` spelled as ECMAScript's `Number::toString` does, the text a host puts
/// in a message when it names a number a program passed.
pub fn number_text(v: f64) -> std::string::String {
    crate::vm::string_coercion::number_text(v)
}

/// An `Any` holding the string `v`.
pub fn string_any(v: &str) -> Any {
    String::from_utf8(v).into()
}

/// An object property key.
pub fn string_key(v: &str) -> String {
    String::from_utf8(v)
}

/// An `Any` holding the string of UTF-16 code units `v`: the spelling of a
/// string no `&str` can hold, one with a lone surrogate.
pub fn string_any_utf16(v: &[u16]) -> Any {
    string_key_utf16(v).to_any()
}

/// An object property key of UTF-16 code units, for the same reason.
pub fn string_key_utf16(v: &[u16]) -> String {
    v.iter().copied().to_string()
}

/// An `Any` holding the bigint `v`.
pub fn bigint_any(v: i64) -> Any {
    Into::<BigInt>::into(v).to_any()
}

/// An `Any` holding the bigint of any size whose magnitude is `words`, least
/// significant word first, negated if `negative`: the spelling of a literal
/// outside `i64`, which [`bigint_any`] cannot take. A zero magnitude is `0n`
/// whatever the sign, and leading zero words are dropped.
pub fn bigint_any_words(negative: bool, words: &[u64]) -> Any {
    let sign = if negative {
        Sign::Negative
    } else {
        Sign::Positive
    };
    BigInt::normalize_new(sign, words.iter().copied()).to_any()
}

/// Runs one part of a module initializer, as a function of its own.
///
/// Every module-level local of a program lives to the end of its
/// initializer, so as one function the initializer grows with the program,
/// and a compiler's time for a function grows faster than the function. The
/// printer cuts the statements into parts, each a closure given to this
/// function. Its one job is not to be inlined: each closure type is an
/// instance of it, compiled apart from the initializer that calls it.
#[inline(never)]
pub fn module_part<R>(part: impl FnOnce() -> R) -> R {
    part()
}

/// An `Any` holding the number whose IEEE 754 bits are `v` — the one
/// spelling `fjs/media/rust` gives every number, so a generated module holds
/// the double a JavaScript engine held, bit for bit, `-0` included, except a
/// `NaN`: the language has one, so every `NaN` arrives as the quiet,
/// empty-payload one, whatever sign or payload the engine held it with.
pub fn f64_any(v: u64) -> Any {
    Number::from(f64::from_bits(v)).to_any()
}

/// A static function read from the runtime value by its id, `Object.is`:
/// what a compiled module's read of a static spells,
/// `static_read(&runtime, "Object.is")` — the value's `static` function,
/// called with the id — the one closure the runtime holds for it, so two
/// reads are one function, as `Object.is === Object.is` is in JavaScript.
/// An id the runtime answers no function for is refused
/// ([`error::no_static_function`]): the parser admitted the id, so the
/// runtime's table is incomplete, and `undefined` would be a plausible
/// wrong answer. A throw of `static` itself is the read's.
pub fn static_read(runtime: ViewAny<'_>, path: &str) -> Any {
    static_read_keys(
        runtime,
        String::from_static(&crate::vm::known_strings::STATIC),
        String::from_utf8(path),
    )
}

/// The compiled native module supplies both VM strings from its static literals.
pub fn static_read_keys(runtime: ViewAny<'_>, provider: String, path: String) -> Any {
    let read = runtime.dot_key(provider.to_any()).end();
    let value = read
        .view()
        .call([path.clone().to_any()].to_array().to_any());
    match Function::try_from(value) {
        Ok(f) => f.to_any(),
        Err(_) => throw(error::no_static_function(&std::string::String::from(path))),
    }
}

/// JavaScript's `===`, as the `Any` generated code needs. A comparison only
/// looks at its operands, so it takes a view of each; a condition needs no
/// `Any` and is [`ViewAny::strict_eq`] itself.
pub fn strict_eq(a: ViewAny<'_>, b: ViewAny<'_>) -> Any {
    a.strict_eq(b).to_any()
}

/// `!==`, the negation of [`strict_eq`].
pub fn strict_ne(a: ViewAny<'_>, b: ViewAny<'_>) -> Any {
    a.strict_ne(b).to_any()
}

/// One item of an array literal or a call's argument list, as
/// [`spread_array`] and [`spread_call`] read it: a value, or an established
/// spread iterator ([`Any::get_iterator`]).
pub enum ArrayItem<'a> {
    Value(Any),
    Spread(IteratorRecord),
    Array(ViewArray<'a>),
    String(ViewString<'a>),
}

/// An item that is its own value, `a` in `[a, ...b]`.
pub fn value_item(v: Any) -> ArrayItem<'static> {
    ArrayItem::Value(v)
}

/// A spread item, `...b` in `[a, ...b]`. Take its iterator here so a
/// non-iterable operand throws before the next operand is evaluated.
/// Iteration itself cannot throw or run represented code for the VM's
/// immutable arrays and strings ([`IteratorRecord`]).
pub fn spread_item(v: Any) -> ArrayItem<'static> {
    ArrayItem::Spread(v.get_iterator())
}

/// Validate a borrowed spread at the same evaluation point as [`spread_item`].
pub fn spread_item_view(v: ViewAny<'_>) -> ArrayItem<'_> {
    if let Some(a) = v.try_array() {
        ArrayItem::Array(a)
    } else if let Some(s) = v.try_string() {
        ArrayItem::String(s)
    } else {
        throw(error::not_iterable())
    }
}

/// Keep the fallback spread alive for as long as the pattern reads it.
pub enum Destructured<'a> {
    Borrowed(ViewAny<'a>),
    Materialized(Any),
}

impl Destructured<'_> {
    pub fn view(&self) -> ViewAny<'_> {
        match self {
            Self::Borrowed(array) => *array,
            Self::Materialized(array) => array.view(),
        }
    }
}

/// The array read by a destructuring pattern, equivalent to `isArray(a) ? a : [...a]`.
pub fn destructure(input: ViewAny<'_>) -> Destructured<'_> {
    if input.is_array() {
        Destructured::Borrowed(input)
    } else {
        Destructured::Materialized(spread_array([spread_item_view(input)]))
    }
}

/// Reserve space for `additional` elements, throwing a VM `RangeError`
/// if the allocation fails.
fn reserve(values: &mut Vec<Any>, additional: usize) {
    if values.try_reserve(additional).is_err() {
        throw(error::array_too_long());
    }
}

/// The array an item list holds, a spread among them: each value an
/// element, and each spread every value its operand iterates, in order.
///
/// Each spread has already validated its operand. Check the length against
/// JavaScript's limit of `2³² − 1` before allocating. An array iterator knows its
/// exact length, but a string iterator can only give a lower bound without
/// walking the code points. Check again as each element is added. Delaying
/// iteration is unobservable because stepping these iterators cannot throw
/// or run user code.
///
/// Exceeding the limit or failing to reserve space for the elements throws
/// a `RangeError`. The container constructor still allocates a second copy
/// and can abort if that allocation fails (`todo/131-non-panicking-allocator.md`).
pub fn spread_array<'a>(items: impl IntoIterator<Item = ArrayItem<'a>>) -> Any {
    let parts: Vec<_> = items.into_iter().collect();
    let at_least: u64 = parts
        .iter()
        .map(|p| match p {
            ArrayItem::Value(_) => 1,
            ArrayItem::Array(a) => u64::from(a.length()),
            ArrayItem::String(s) => u64::from(s.length().div_ceil(2)),
            ArrayItem::Spread(i) => i.size_hint().0 as u64,
        })
        .sum();
    let limit = u64::from(u32::MAX);
    if at_least > limit {
        throw(error::array_too_long());
    }
    let mut values = Vec::new();
    reserve(&mut values, at_least as usize);
    let mut push = |v: Any| {
        if values.len() as u64 == limit {
            throw(error::array_too_long());
        }
        reserve(&mut values, 1);
        values.push(v);
    };
    for part in parts {
        match part {
            ArrayItem::Value(v) => push(v),
            ArrayItem::Array(a) => {
                for i in 0..a.length() {
                    push(a.item(i).to_any());
                }
            }
            ArrayItem::String(s) => {
                let mut next = 0;
                while let Some(value) = next_code_point(&s, &mut next) {
                    push(value);
                }
            }
            ArrayItem::Spread(i) => i.for_each(&mut push),
        }
    }
    values.to_array().to_any()
}

/// `f(...)` over an argument list holding a spread: the arguments
/// [`spread_array`] builds, then the call, so a spread's throw comes first,
/// as JavaScript evaluates the arguments before it calls.
pub fn spread_call<'a>(f: ViewAny<'_>, items: impl IntoIterator<Item = ArrayItem<'a>>) -> Any {
    f.call(spread_array(items))
}

/// One entry of an object literal, as [`spread_object`] reads it: a
/// property, a key and its value, or a spread whose entries the value
/// gives ([`Any::object_spread`]).
pub enum ObjectItem<'a> {
    Property(String, Any),
    Spread(Any),
    Borrowed(ViewAny<'a>),
}

/// A property entry, `k: v` in `{k: v, ...o}`. A computed key uses
/// `property_item(key.to_string(), value)`, establishing its string conversion
/// before the value argument is evaluated. The VM has no symbols, so
/// [`Any::to_string`] supplies `ToPropertyKey` for its values.
/// A plain object becomes `"[object Object]"`; an own callable `toString`
/// supplies the primitive, with `valueOf` as the fallback if needed. A throw or
/// failure to produce a primitive propagates before the value starts.
pub fn property_item(k: String, v: Any) -> ObjectItem<'static> {
    ObjectItem::Property(k, v)
}

/// A spread entry, `...o` in `{k: v, ...o}`.
pub fn spread_entries(v: Any) -> ObjectItem<'static> {
    ObjectItem::Spread(v)
}

/// Borrow the spread source until the object copies its entries.
pub fn spread_entries_view(v: ViewAny<'_>) -> ObjectItem<'_> {
    ObjectItem::Borrowed(v)
}

/// The object an entry list holds, a spread among them: each property and
/// each spread's entries appended in order to the raw property list, so a
/// later key overwrites an earlier one's value and keeps its position, as
/// JavaScript's does, through the view every reader takes
/// ([`Object::own_entries`](crate::vm::Object::own_entries)).
pub fn spread_object<'a>(items: impl IntoIterator<Item = ObjectItem<'a>>) -> Any {
    let mut entries = Vec::new();
    for item in items {
        match item {
            ObjectItem::Property(k, v) => entries.push((k, v)),
            ObjectItem::Spread(v) => entries.extend(v.object_spread()),
            ObjectItem::Borrowed(v) => {
                if let Some(o) = v.try_object() {
                    entries.extend(o.borrowed_entries());
                } else if let Some(a) = v.try_array() {
                    entries.extend(
                        (0..a.length()).map(|i| (index_key(i as usize), a.item(i).to_any())),
                    );
                } else if let Some(s) = v.try_string() {
                    entries.extend(
                        (0..s.length())
                            .map(|i| (index_key(i as usize), String::of_unit(s.item(i)).to_any())),
                    );
                }
            }
        }
    }
    entries.to_object().to_any()
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::vm::{Function, Ref};
    use crate::{
        common::sized_index::SizedIndex,
        vm::{Array, Object, test::assert_throws},
    };

    #[test]
    fn strings() {
        let direct: Any = String::from_utf8("a").into();
        assert_eq!(string_any("a"), direct);
        let key: String = String::from_utf8("a");
        assert_eq!(string_key("a"), key);
    }

    #[test]
    fn module_parts() {
        let earlier = f64_any(0x3ff0_0000_0000_0000);
        // A part reads an earlier local where it stands and hands back its own.
        let (a, b) = module_part(|| {
            let a = earlier.clone();
            let b = strict_eq(a.view(), earlier.view());
            (a, b)
        });
        assert_eq!(a, earlier);
        assert_eq!(b, true.to_any());
    }

    #[test]
    fn bigints() {
        assert_eq!(bigint_any(-1), Into::<BigInt>::into(-1i64).to_any());
    }

    #[test]
    fn bigints_of_any_size() {
        let word = |negative, words: &[u64]| bigint_any_words(negative, words);
        // Within `i64` it agrees with `bigint_any`, `i64::MIN` included.
        assert_eq!(word(false, &[1]), bigint_any(1));
        assert_eq!(word(true, &[1 << 63]), bigint_any(i64::MIN));
        assert_eq!(word(false, &[i64::MAX as u64]), bigint_any(i64::MAX));
        // Zero is `0n`, signed or padded.
        assert_eq!(word(true, &[]), bigint_any(0));
        assert_eq!(word(true, &[0, 0]), bigint_any(0));
        // A word boundary: `2n ** 64n`, and its negation.
        let two_64 = word(false, &[0, 1]);
        assert_eq!(two_64, bigint_any(1) << bigint_any(64));
        assert_eq!(word(true, &[0, 1, 0]), -two_64.clone());
        assert_ne!(two_64, word(false, &[1, 1]));
        // Several words, as the decimal `123456789012345678901234567890n`.
        let big = word(false, &[0xC373_E0EE_4E3F_0AD2, 0x1_8EE9_0FF6]);
        assert_eq!(
            big.to_string(),
            String::from_utf8("123456789012345678901234567890")
        );
    }

    #[test]
    fn numbers_as_text() {
        assert_eq!(number_text(f64::NAN), "NaN");
        assert_eq!(number_text(-0.0), "0");
        assert_eq!(number_text(-1.5), "-1.5");
        assert_eq!(number_text(1e21), "1e+21");
        assert_eq!(number_text(1e-7), "1e-7");
        // A tie between two candidates of one length goes to the even digit.
        assert_eq!(
            number_text(0x6_b5a4_ff2c_1a40_u64 as f64 + 0.25),
            "1888570120608320.2"
        );
    }

    #[test]
    fn numbers_by_their_bits() {
        let bits = |v: Any| match v.unpack_ref() {
            Ref::Number(x) => f64::from(x).to_bits(),
            _ => panic!("a number"),
        };
        assert_eq!(bits(f64_any(0x4002_6666_6666_6666)), 2.3f64.to_bits());
        assert_eq!(bits(f64_any(0x8000_0000_0000_0000)), (-0f64).to_bits());
        assert_eq!(bits(f64_any(0x7ff8_0000_0000_0000)), 0x7ff8_0000_0000_0000);
    }

    /// The two answer each other's negation, `NaN` against itself included:
    /// `NaN === NaN` is `false` and `NaN !== NaN` is `true`, as in JavaScript.
    #[test]
    fn strict_equality() {
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let nan = || f64_any(0x7ff8_0000_0000_0000);
        assert_eq!(strict_eq(one().view(), one().view()), true.to_any());
        assert_eq!(strict_ne(one().view(), one().view()), false.to_any());
        assert_eq!(strict_eq(nan().view(), nan().view()), false.to_any());
        assert_eq!(strict_ne(nan().view(), nan().view()), true.to_any());
        assert_eq!(
            strict_eq(one().view(), string_any("1").view()),
            false.to_any()
        );
    }

    /// The elements of an array result, compared by value: `==` on two
    /// arrays is `===`, identity.
    fn elements(r: Any) -> Vec<Any> {
        Array::try_from(r).unwrap().into_iter().collect()
    }

    /// `[1, ...'ab', ...[2]]` is `[1, 'a', 'b', 2]`, an empty spread adds
    /// nothing, and a spread of what is not iterable throws.
    #[test]
    fn spread_arrays() {
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let two = || f64_any(0x4000_0000_0000_0000);
        let inner: Any = [two()].to_array().to_any();
        assert_eq!(
            elements(spread_array([
                value_item(one()),
                spread_item(string_any("ab")),
                spread_item(inner),
            ])),
            [one(), string_any("a"), string_any("b"), two()]
        );
        let empty: Any = [].to_array().to_any();
        assert!(
            elements(spread_array([
                spread_item(string_any("")),
                spread_item(empty)
            ]))
            .is_empty()
        );
        assert_throws(|| spread_item(one()), error::not_iterable());
    }

    /// Generated lists propagate each spread's admission before evaluating
    /// the next operand, even when that operand would fail differently.
    #[test]
    fn spread_admission_precedes_later_operands() {
        use crate::vm::Nullish;
        use core::cell::Cell;

        let reached = Cell::new(false);
        let later = || -> Any {
            reached.set(true);
            throw(string_any("later"))
        };
        assert_throws(
            || spread_array([spread_item(Nullish::Null.to_any()), value_item(later())]),
            error::not_iterable(),
        );
        let null = Nullish::Null.to_any();
        assert_throws(
            || spread_array([spread_item_view(null.view()), value_item(later())]),
            error::not_iterable(),
        );
        assert!(!reached.get());
    }

    #[test]
    fn borrowed_spreads() {
        let text = string_any("😀");
        let array = [string_any("a")].to_array().to_any();
        assert_eq!(
            elements(spread_array([
                spread_item_view(array.view()),
                spread_item_view(text.view())
            ])),
            [string_any("a"), string_any("😀")]
        );
        let object = [
            (string_key("b"), string_any("old")),
            (string_key("2"), string_any("index")),
            (string_key("b"), string_any("new")),
        ]
        .to_object()
        .to_any();
        for source in [object, array, text, Any::undefined()] {
            let copy = spread_object([spread_entries_view(source.view())]);
            assert_eq!(
                copy.object_spread().collect::<Vec<_>>(),
                source.object_spread().collect::<Vec<_>>()
            );
        }
    }

    /// 65,537 spreads of one 65,536-element array would produce 2³² + 2¹⁶
    /// elements. The exact iterator lengths let us throw a `RangeError`
    /// before allocating space for them.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn spread_array_too_long() {
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let block: Any = (0..65_536)
            .map(|_| one())
            .collect::<Vec<_>>()
            .to_array()
            .to_any();
        let too_many = (0..65_537).map(|_| spread_item(block.clone()));
        assert_throws(|| spread_array(too_many), error::array_too_long());
        let within = (0..2).map(|_| spread_item(block.clone()));
        assert_eq!(elements(spread_array(within)).len(), 131_072);
    }

    /// A failed reservation under the limit also throws a `RangeError`.
    /// 65,535 spreads of one 65,537-element array are exactly `2³² − 1`
    /// elements. Skip the test when that reservation succeeds to avoid
    /// consuming the machine's memory.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn spread_array_unbacked() {
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let block: Any = (0..65_537)
            .map(|_| one())
            .collect::<Vec<_>>()
            .to_array()
            .to_any();
        let all = u32::MAX as usize;
        if Vec::<Any>::new().try_reserve(all).is_ok() {
            return;
        }
        let spreads = (0..65_535).map(|_| spread_item(block.clone()));
        assert_throws(|| spread_array(spreads), error::array_too_long());
    }

    /// `reserve` is the one place a refused reservation becomes the
    /// `RangeError`, and `usize::MAX` elements overflow the capacity of every
    /// `Vec` on every platform, so this holds where `spread_array_unbacked`
    /// skips itself. It does not show that `spread_array` calls it: that
    /// takes an allocator that refuses a real request.
    #[test]
    fn reserve_refuses_what_no_vec_can_hold() {
        let mut values: Vec<Any> = Vec::new();
        assert_throws(|| reserve(&mut values, usize::MAX), error::array_too_long());
        assert!(values.is_empty());
        reserve(&mut values, 3);
        assert!(values.capacity() >= 3);
    }

    /// The callee receives the spread values as its arguments. A spread's
    /// throw takes precedence over a call to a non-function.
    #[test]
    fn spread_calls() {
        let identity: Any =
            Function::static_function(|_, args| args.to_array().to_any(), 0, [].to_array(), None)
                .to_any();
        assert_eq!(
            elements(spread_call(
                identity.view(),
                [spread_item(string_any("ab"))]
            )),
            [string_any("a"), string_any("b")]
        );
        let one = || f64_any(0x3ff0_0000_0000_0000);
        assert_throws(
            || spread_call(one().view(), [spread_item(one())]),
            error::not_iterable(),
        );
        assert_throws(
            || spread_call(one().view(), [spread_item(string_any("ab"))]),
            error::unexpected_type(),
        );
    }

    /// `{a: 1, ...{b: 2, a: 3}, ...'x'}` is `{0: 'x', a: 3, b: 2}`: the
    /// spread's `a` overwrites the first one's value and keeps its
    /// position, and the index key comes first; `{...null}` adds nothing.
    #[test]
    fn spread_objects() {
        use crate::vm::{Nullish, Object, ToObject};
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let two = || f64_any(0x4000_0000_0000_0000);
        let three = || f64_any(0x4008_0000_0000_0000);
        let inner: Any = [(string_key("b"), two()), (string_key("a"), three())]
            .to_object()
            .to_any();
        let result = spread_object([
            property_item(string_key("a"), one()),
            spread_entries(inner),
            spread_entries(string_any("x")),
            spread_entries(Nullish::Null.to_any()),
        ]);
        let entries = Object::try_from(result)
            .unwrap()
            .own_entries()
            .collect::<Vec<_>>();
        assert_eq!(
            entries,
            [
                (string_key("0"), string_any("x")),
                (string_key("a"), three()),
                (string_key("b"), two()),
            ]
        );
    }

    /// A computed key is its `ToString`, as an own key: a number is its
    /// text and `-0` is `"0"`; a key that cannot be converted throws before
    /// the entry exists.
    #[test]
    fn computed_keys() {
        let one = || f64_any(0x3ff0_0000_0000_0000);
        let negative_zero = || f64_any(0x8000_0000_0000_0000);
        let object = spread_object([
            property_item(one().to_string(), string_any("a")),
            property_item(negative_zero().to_string(), string_any("b")),
            property_item(Any::undefined().to_string(), string_any("c")),
            property_item(string_any("1").to_string(), string_any("d")),
        ]);
        let entries = Object::try_from(object)
            .unwrap()
            .own_entries()
            .collect::<Vec<_>>();
        assert_eq!(
            entries,
            [
                (string_key("0"), string_any("b")),
                (string_key("1"), string_any("d")),
                (string_key("undefined"), string_any("c")),
            ]
        );
        let plain = Object::default().to_any();
        let item = property_item(plain.to_string(), one());
        let ObjectItem::Property(key, _) = item else {
            panic!()
        };
        assert_eq!(key, string_key("[object Object]"));
    }

    /// An own conversion method supplies the key, and its errors propagate.
    #[test]
    fn computed_key_conversion() {
        let with_to_string =
            |method: Any| -> Any { [(string_key("toString"), method)].to_object().to_any() };
        let method =
            Function::static_function(|_, _| string_any("own"), 0, [].to_array(), None).to_any();
        let item = property_item(with_to_string(method).to_string(), string_any("value"));
        let object = Object::try_from(spread_object([item])).unwrap();
        assert_eq!(
            object.own_entries().collect::<Vec<_>>(),
            [(string_key("own"), string_any("value"))]
        );

        let method = Function::static_function(
            |_, _| throw(string_any("key conversion failed")),
            0,
            [].to_array(),
            None,
        )
        .to_any();
        // Distinct throws show which operand was evaluated first.
        let later = || -> Any { throw(string_any("value failed")) };
        assert_throws(
            || property_item(with_to_string(method).to_string(), later()),
            string_any("key conversion failed"),
        );
        assert_throws(
            || with_to_string(f64_any(0)).to_string(),
            error::cannot_convert_to_primitive(),
        );

        assert_throws(
            || property_item(string_any("own").to_string(), later()),
            string_any("value failed"),
        );
    }

    /// A string of code units holds what no `&str` can, a lone surrogate,
    /// and agrees with the `&str` spelling where both exist.
    #[test]
    fn strings_of_code_units() {
        let lone = string_key_utf16(&[0x61, 0xd800]);
        assert_eq!(lone.length(), 2);
        assert_eq!(lone.item(1), 0xd800);
        assert_eq!(string_any_utf16(&[0x61, 0x62]), string_any("ab"));
        assert_eq!(string_key_utf16(&[]), string_key(""));
    }
}
