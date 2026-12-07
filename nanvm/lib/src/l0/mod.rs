//! L0, the core of the WASM runtime interface
//! ([`l0-design.md`](../../../../doc/sasha-gil/wasm/l0-design.md)), as typed
//! Rust over [`Any`].
//!
//! Each function operates on NaNVM values under its L0 name.
//! The types are Rust's, not the ABI's: an index is a `u32`, the bytes of
//! a string or a bigint are a slice, a container is built through a
//! [`Builder`], and [`call`] answers a `Result`. `dup` and `drop` are
//! `Clone` and `Drop`, and an argument is borrowed unless the design says
//! the function takes it.
//!
//! Where WASM traps, a function here panics, with the text the
//! FunctionalScript view of L0 throws, `l0.<name>: <reason>`, so the tests
//! below and that view's proofs check the same preconditions.
//!
//! An object answers its properties as [`Object::own_entries`] lists them:
//! each key once, array-index keys first, as a JavaScript host and the
//! FunctionalScript view do. NaNVM keeps an object's properties as they
//! were written, so a read reads them in place where they already are that
//! view ([`Object::lists_own_entries`]), as an object that `seal` built
//! always is, and computes the view otherwise.

pub mod abi;

#[cfg(test)]
mod test;

use crate::{
    common::sized_index::SizedIndex,
    sign::Sign,
    vm::{
        Any, Array, BigInt, Function, HostCode, Nullish, Number, Object, Property, String, ToAny,
        ToArray, ToObject, ToString,
    },
};

/// A value's kind, as L0 `kind` answers it. The tags are part of the ABI
/// version.
#[repr(u8)]
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Kind {
    Undefined = 0,
    Null = 1,
    Boolean = 2,
    Number = 3,
    String = 4,
    BigInt = 5,
    Array = 6,
    Object = 7,
    Function = 8,
}

/// The panic of a broken precondition: what traps in WASM.
fn trap(name: &str, reason: &str) -> ! {
    panic!("l0.{name}: {reason}")
}

/// L0 `kind`.
pub fn kind(v: &Any) -> Kind {
    match v {
        Any::Nullish(Nullish::Undefined) => Kind::Undefined,
        Any::Nullish(Nullish::Null) => Kind::Null,
        Any::Boolean(_) => Kind::Boolean,
        Any::Number(_) => Kind::Number,
        Any::String(_) => Kind::String,
        Any::BigInt(_) => Kind::BigInt,
        Any::Array(_) => Kind::Array,
        Any::Object(_) => Kind::Object,
        Any::Function(_) => Kind::Function,
    }
}

// Casts: the typed value inside an `any` of a known kind, or the trap.

fn as_string<'a>(name: &str, v: &'a Any) -> &'a String {
    match v {
        Any::String(value) => value,
        _ => trap(name, "not a string"),
    }
}

fn as_bigint<'a>(name: &str, v: &'a Any) -> &'a BigInt {
    match v {
        Any::BigInt(value) => value,
        _ => trap(name, "not a bigint"),
    }
}

fn as_array<'a>(name: &str, v: &'a Any) -> &'a Array {
    match v {
        Any::Array(value) => value,
        _ => trap(name, "not an array"),
    }
}

fn as_object<'a>(name: &str, v: &'a Any) -> &'a Object {
    match v {
        Any::Object(value) => value,
        _ => trap(name, "not an object"),
    }
}

fn as_function<'a>(name: &str, v: &'a Any) -> &'a Function {
    match v {
        Any::Function(value) => value,
        _ => trap(name, "not a function"),
    }
}

/// `i` when it indexes `n` positions.
fn index(name: &str, i: u32, n: u32) -> u32 {
    if i >= n {
        trap(name, "not an index")
    }
    i
}

// Scalars.

/// L0 `undefined`.
pub fn undefined() -> Any {
    Any::undefined()
}

/// L0 `null`.
pub fn null() -> Any {
    Nullish::Null.to_any()
}

/// L0 `to_f64`.
pub fn to_f64(v: &Any) -> f64 {
    match v {
        Any::Number(n) => f64::from(*n),
        _ => trap("to_f64", "not a number"),
    }
}

/// L0 `from_f64`. A `NaN` loses its payload.
pub fn from_f64(x: f64) -> Any {
    Number::from(x).to_any()
}

/// L0 `to_bool`.
pub fn to_bool(v: &Any) -> bool {
    match v {
        Any::Boolean(b) => *b,
        _ => trap("to_bool", "not a boolean"),
    }
}

/// L0 `from_bool`, which also makes the constants `true` and `false`.
pub fn from_bool(b: bool) -> Any {
    b.to_any()
}

// Bytes.

/// L0 `make_string`: a string of UTF-16 units.
pub fn make_string(units: &[u16]) -> Any {
    fits("make_string", units.len() as u64);
    units.iter().copied().to_string().to_any()
}

/// L0 `read_units`: the units of `s` from `start`, as many as `out` holds.
pub fn read_units(s: &Any, start: u32, out: &mut [u16]) {
    let s = as_string("read_units", s);
    let range = range("read_units", start, out.len(), s.length());
    for (o, i) in out.iter_mut().zip(range) {
        *o = s.item(i);
    }
}

/// L0 `make_bigint`: a sign, `0`, `1` or `-1`, and a magnitude in `u64`
/// words, least significant first, in its canonical form only: no leading
/// zero word, and the sign `0` for zero alone
/// ([`l0-design.md` §19](../../../../doc/sasha-gil/wasm/l0-design.md#19-bigints-are-canonical)).
pub fn make_bigint(sign: i32, words: &[u64]) -> Any {
    let sign = match (sign, words.last()) {
        (0, None) => Sign::Positive,
        (1, Some(&w)) if w != 0 => Sign::Positive,
        (-1, Some(&w)) if w != 0 => Sign::Negative,
        _ => trap("make_bigint", "not canonical"),
    };
    BigInt::normalize_new(sign, words.iter().copied()).to_any()
}

/// L0 `sign`: `0` for zero, `1` for a positive bigint and `-1` for a
/// negative one.
pub fn sign(b: &Any) -> i32 {
    let b = as_bigint("sign", b);
    if b.length() == 0 {
        return 0;
    }
    match b.sign() {
        Sign::Positive => 1,
        Sign::Negative => -1,
    }
}

/// L0 `read_words`: the words of `b`'s magnitude from `start`, as many as
/// `out` holds.
pub fn read_words(b: &Any, start: u32, out: &mut [u64]) {
    let b = as_bigint("read_words", b);
    let range = range("read_words", start, out.len(), b.length());
    for (o, i) in out.iter_mut().zip(range) {
        *o = b.item(i);
    }
}

/// The positions `start..start + len` when they lie inside `n`.
fn range(name: &str, start: u32, len: usize, n: u32) -> core::ops::Range<u32> {
    match u32::try_from(len)
        .ok()
        .and_then(|len| start.checked_add(len))
    {
        Some(end) if end <= n => start..end,
        _ => trap(name, "not a range"),
    }
}

// Strings.

/// A string's length is a `u32`: a longer one traps, as running out of
/// memory does, rather than wrap.
fn fits(name: &str, len: u64) {
    if len > u64::from(u32::MAX) {
        trap(name, "too long")
    }
}

/// L0 `unit`: the UTF-16 unit `i` of a string.
pub fn unit(s: &Any, i: u32) -> u16 {
    let s = as_string("unit", s);
    s.item(index("unit", i, s.length()))
}

/// L0 `from_unit`: the string of one UTF-16 unit.
pub fn from_unit(u: u16) -> Any {
    [u].to_string().to_any()
}

/// L0 `concat`: two strings joined.
pub fn concat(a: &Any, b: &Any) -> Any {
    let a = as_string("concat", a);
    let b = as_string("concat", b);
    fits("concat", u64::from(a.length()) + u64::from(b.length()));
    a.concat(b).to_any()
}

/// L0 `substring`: the units of `s` from `start` up to `end`, where
/// `start <= end <= length`. It neither clamps nor counts from the end.
pub fn substring(s: &Any, start: u32, end: u32) -> Any {
    let s = as_string("substring", s);
    let end = index("substring", end, s.length() + 1);
    let start = index("substring", start, end + 1);
    (start..end).map(|i| s.item(i)).to_string().to_any()
}

fn string_units(s: &String) -> impl Iterator<Item = u16> + '_ {
    (0..s.length()).map(|i| s.item(i))
}

/// L0 `join`: the strings of an array joined, with `separator` between two
/// of them ([`l0-design.md` §22](../../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)).
/// Each item and the separator must be strings.
pub fn join(parts: &Any, separator: &Any) -> Any {
    let parts = as_array("join", parts);
    let separator = as_string("join", separator);
    let parts: Vec<&String> = parts
        .as_slice()
        .iter()
        .map(|p| as_string("join", p))
        .collect();
    let len = parts.iter().map(|p| u64::from(p.length())).sum::<u64>()
        + u64::from(separator.length()) * parts.len().saturating_sub(1) as u64;
    fits("join", len);
    let mut units: Vec<u16> = Vec::with_capacity(len as usize);
    for (i, p) in parts.into_iter().enumerate() {
        if i > 0 {
            units.extend(string_units(separator));
        }
        units.extend(string_units(p));
    }
    units.to_string().to_any()
}

// Containers.

/// An open container: what L0's `begin_array` and `begin_object` answer,
/// filled by `push`, `push_all` or `push_property` with exactly the number of items it
/// was begun with, then sealed.
pub struct Builder {
    len: u32,
    items: Items,
}

enum Items {
    Array(Vec<Any>),
    Object(Vec<Property>),
}

impl Builder {
    fn count(&self) -> usize {
        match &self.items {
            Items::Array(items) => items.len(),
            Items::Object(properties) => properties.len(),
        }
    }

    fn has_room(&self, name: &str) {
        if self.count() >= self.len as usize {
            trap(name, "full")
        }
    }

    /// L0 `push`: the next item of an array. It takes `v`.
    pub fn push(&mut self, v: Any) {
        self.has_room("push");
        match &mut self.items {
            Items::Array(items) => items.push(v),
            Items::Object(_) => trap("push", "not an array builder"),
        }
    }

    /// L0 `push_all`: each item of the array `a`, in its order, as the next
    /// items of an array. It borrows `a`.
    pub fn push_all(&mut self, a: &Any) {
        let a = as_array("push_all", a);
        let room = self.len as usize - self.count();
        match &mut self.items {
            Items::Array(items) if a.length() as usize <= room => {
                items.extend_from_slice(a.as_slice())
            }
            Items::Array(_) => trap("push_all", "full"),
            Items::Object(_) => trap("push_all", "not an array builder"),
        }
    }

    /// L0 `push_property`: the next property of an object. It takes `key`,
    /// which must be a string, and `v`.
    pub fn push_property(&mut self, key: Any, v: Any) {
        self.has_room("push_property");
        let Any::String(key) = key else {
            trap("push_property", "not a string")
        };
        match &mut self.items {
            Items::Object(properties) => properties.push((key, v)),
            Items::Array(_) => trap("push_property", "not an object builder"),
        }
    }

    /// L0 `seal`: the container. An object keeps each key once, at its
    /// first position with its last value, as the literal `{ a: 1, a: 2 }`
    /// does.
    pub fn seal(self) -> Any {
        if self.count() != self.len as usize {
            trap("seal", "not full")
        }
        match self.items {
            Items::Array(items) => items.to_array().to_any(),
            Items::Object(properties) => {
                let o: Object = properties.to_object();
                o.own_entries().to_object().to_any()
            }
        }
    }
}

/// L0 `begin_array`: a builder of an array of `len` items.
pub fn begin_array(len: u32) -> Builder {
    Builder {
        len,
        items: Items::Array(Vec::with_capacity(len as usize)),
    }
}

/// L0 `begin_object`: a builder of an object of `len` properties, before
/// repeated keys merge.
pub fn begin_object(len: u32) -> Builder {
    Builder {
        len,
        items: Items::Object(Vec::with_capacity(len as usize)),
    }
}

/// L0 `length`
/// ([`l0-design.md` §18](../../../../doc/sasha-gil/wasm/l0-design.md#18-what-length-item-and-key-mean-for-each-kind)):
/// a string's UTF-16 units, a bigint's `u64` words, an array's items, an
/// object's properties, and a function's declared parameters.
pub fn length(v: &Any) -> u32 {
    match v {
        Any::String(s) => s.length(),
        Any::BigInt(b) => b.length(),
        Any::Array(a) => a.length(),
        Any::Object(o) if o.lists_own_entries() => o.length(),
        Any::Object(o) => o.own_entries().len() as u32,
        Any::Function(f) => f.length(),
        _ => trap(
            "length",
            "not a string, a bigint, an array, an object or a function",
        ),
    }
}

/// L0 `item`: the item `i` of an array, or the value of the property `i`
/// of an object.
pub fn item(v: &Any, i: u32) -> Any {
    match v {
        Any::Array(a) => a[index("item", i, a.length())].clone(),
        Any::Object(o) => property("item", o, i).1,
        _ => trap("item", "not an array or an object"),
    }
}

/// L0 `key`: the key of the property `i` of an object.
pub fn key(o: &Any, i: u32) -> Any {
    property("key", as_object("key", o), i).0.to_any()
}

fn property(name: &str, o: &Object, i: u32) -> Property {
    if o.lists_own_entries() {
        return o.property_at(index(name, i, o.length()));
    }
    let mut entries = o.own_entries();
    let i = index(name, i, entries.len() as u32);
    entries.swap_remove(i as usize)
}

/// L0 `find`: the index of the property `key` of an object, or `-1`. The
/// key must be a string.
pub fn find(o: &Any, key: &Any) -> i32 {
    let o = as_object("find", o);
    let key = as_string("find", key);
    if o.lists_own_entries() {
        return (0..o.length())
            .position(|i| o.key_at(i) == *key)
            .map_or(-1, |i| i as i32);
    }
    o.own_entries()
        .iter()
        .position(|(k, _)| k == key)
        .map_or(-1, |i| i as i32)
}

// Functions.

/// L0 `make_function`: a function of `code` over `frame`, a sealed array,
/// declaring `length` parameters. NaNVM keeps a function's text as a
/// `&'static str`, where L0 passes a string value.
pub fn make_function(code: HostCode, frame: Any, length: u32, text: Option<&'static str>) -> Any {
    let Any::Array(frame) = frame else {
        trap("make_function", "not an array")
    };
    Function::host_function(code, length, frame, text).to_any()
}

/// L0 `call`: `f` called with `args`, a sealed array. `Err` is a thrown
/// value, status 1 in the ABI.
pub fn call(f: &Any, args: &Any) -> Result<Any, Any> {
    let f = as_function("call", f);
    f.call(as_array("call", args).clone())
}

/// L0 `frame`: the item `i` of the frame of the function whose code is
/// running, read through the code's `self_`.
pub fn frame(self_: &Function, i: u32) -> Any {
    let frame = self_.frame();
    frame[index("frame", i, frame.len() as u32) as usize].clone()
}

/// L0 `text`: a function's text, or `undefined` for a function that has
/// none.
pub fn text(f: &Any) -> Any {
    as_function("text", f)
        .source_text()
        .map_or_else(Any::undefined, |s| s.to_any())
}

// Identity.

/// L0 `same`: whether two arrays, objects or functions are the same value.
/// A primitive traps: L1 compares those by content.
pub fn same(a: &Any, b: &Any) -> bool {
    match (a, b) {
        (Any::Array(a), Any::Array(b)) => a == b,
        (Any::Object(a), Any::Object(b)) => a == b,
        (Any::Function(a), Any::Function(b)) => a == b,
        (
            Any::Array(_) | Any::Object(_) | Any::Function(_),
            Any::Array(_) | Any::Object(_) | Any::Function(_),
        ) => false,
        _ => trap("same", "not an array, an object or a function"),
    }
}
