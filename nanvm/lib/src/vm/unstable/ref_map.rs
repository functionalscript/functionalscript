//! The reference map, native: what a compiled module's `empty` of
//! `fjs/types/ref_map` is on this VM. A map is a function whose frame holds
//! its entries in a trie over each key's address, so a call takes a number
//! of steps bounded by the address's width, and `O(log n)` of them for `n`
//! keys spread as addresses are. A map keeps its keys alive, so no address
//! is another key's while it is in a map.

use crate::vm::Ref;
use crate::vm::String;
use crate::vm::{Any, Array, Function, ToAny, ToArray, Values, ViewFunction, error, throw};

/// The number of a key's identity: an object's, an array's or a function's.
/// A primitive has none, and is never a key.
fn address(key: &Any) -> Option<usize> {
    match key.unpack_ref() {
        Ref::Object(v) => Some(v.address()),
        Ref::Array(v) => Some(v.address()),
        Ref::Function(v) => Some(v.address()),
        _ => None,
    }
}

/// The path of a key: its address multiplied by an odd number, read from
/// the high bit down. Allocations are aligned, so the low bits of addresses
/// agree, and the low bits of the product agree with them; the high bits
/// take in every bit of the address, so paths part early. The
/// multiplication loses nothing, so two addresses never share a whole path.
fn path(address: usize) -> u64 {
    (address as u64).wrapping_mul(0x9e37_79b9_7f4a_7c15)
}

/// A node, `[key, value, zero, one]`, or `None` where the trie ends.
fn node(v: &Any) -> Option<&Array> {
    v.typed_ref()
}

/// Which child a path takes next, by its high bit: `zero`, at `2`, or
/// `one`, at `3`.
fn child(path: u64) -> u32 {
    if path >> 63 == 0 { 2 } else { 3 }
}

/// The value `key` has under `root`, or `undefined`.
fn find(root: &Any, path: u64, key: &Any) -> Any {
    let Some(n) = node(root) else {
        return Any::undefined();
    };
    if n.with_item(0, |stored| stored == key) {
        return n.item(1).to_any();
    }
    n.with_item(child(path), |child| find(child, path << 1, key))
}

/// The trie under `root` with `key` set to `value`: the nodes on the key's
/// path made anew, the rest shared.
fn set(root: &Any, path: u64, key: &Any, value: &Any) -> Any {
    let Some(n) = node(root) else {
        return [
            key.clone(),
            value.clone(),
            Any::undefined(),
            Any::undefined(),
        ]
        .to_array()
        .to_any();
    };
    if n.with_item(0, |stored| stored == key) {
        return [
            key.clone(),
            value.clone(),
            n.item(2).to_any(),
            n.item(3).to_any(),
        ]
        .to_array()
        .to_any();
    }
    let next = n.with_item(child(path), |child| set(child, path << 1, key, value));
    if child(path) == 2 {
        [
            n.item(0).to_any(),
            n.item(1).to_any(),
            next,
            n.item(3).to_any(),
        ]
    } else {
        [
            n.item(0).to_any(),
            n.item(1).to_any(),
            n.item(2).to_any(),
            next,
        ]
    }
    .to_array()
    .to_any()
}

/// A map's call: the value `key` has, and the same map for a read, or a
/// new map with the key set. A `value` of `undefined` is a read. A
/// primitive key reads as `undefined`, and setting one fails.
fn call(self_: ViewFunction<'_>, args: Values<'_>) -> Any {
    let root = &self_.frame().item(0);
    let key = Any::argument(args, 0);
    let value = Any::argument(args, 1);
    let path = address(&key).map(path);
    let old = path.map_or_else(Any::undefined, |path| find(root, path, &key));
    if value.is_undefined() {
        return [old, self_.keep().to_any()].to_array().to_any();
    }
    let path = path.unwrap_or_else(|| throw(error::reference_map_key()));
    [old, map(set(root, path, &key, &value), self_.source_text())]
        .to_array()
        .to_any()
}

/// The map whose trie is `root`.
fn map(root: Any, text: Option<crate::vm::String>) -> Any {
    Function::function_with_text(call, 2, [root].to_array(), text).to_any()
}

/// A new empty reference map: what a compiled module spells where the
/// EDAG's `['refMap']` is established, a function of its own each time,
/// as a closure is. `text` is the map's text, which every map made from
/// this one answers `String(m)` with.
pub fn ref_map(text: Option<&'static str>) -> Any {
    ref_map_with_text(text.map(String::from_utf8))
}

/// Create a reference map with source text held in a VM string.
pub fn ref_map_with_text(text: Option<crate::vm::String>) -> Any {
    map(Any::undefined(), text)
}

#[cfg(test)]
mod test {
    use super::ref_map;
    use crate::vm::{Any, Array, String, ToAny, ToArray, ToObject, error, test::assert_throws};

    fn object() -> Any {
        [(String::from_utf8("x"), 1.0.to_any())]
            .to_object()
            .to_any()
    }

    /// `m(key)` or `m(key, value)`, as its pair.
    fn call(m: &Any, args: impl IntoIterator<Item = Any>) -> [Any; 2] {
        let pair: Array = m
            .view()
            .call(args.into_iter().collect::<Vec<_>>().to_array().to_any())
            .try_into()
            .unwrap();
        pair.try_into().ok().unwrap()
    }

    fn get(m: &Any, key: &Any) -> Any {
        let [value, same] = call(m, [key.clone()]);
        assert!(same == *m);
        value
    }

    fn put(m: &Any, key: &Any, value: Any) -> Any {
        let [_, next] = call(m, [key.clone(), value]);
        next
    }

    /// A read answers the key's value and the same map, the empty map
    /// included; a set answers the value the key had and a new map, and
    /// leaves the old one as it was.
    #[test]
    fn read_and_set() {
        let empty = ref_map(None);
        let key = object();
        assert!(get(&empty, &key) == Any::undefined());
        let [previous, one] = call(&empty, [key.clone(), 1.0.to_any()]);
        assert!(previous == Any::undefined());
        assert!(one != empty);
        assert!(get(&one, &key) == 1.0.to_any());
        assert!(get(&empty, &key) == Any::undefined());
        let [old, two] = call(&one, [key.clone(), 2.0.to_any()]);
        assert!(old == 1.0.to_any());
        assert!(get(&two, &key) == 2.0.to_any());
        assert!(get(&one, &key) == 1.0.to_any());
        // a value of `undefined` is a read
        let [value, same] = call(&two, [key.clone(), Any::undefined()]);
        assert!(value == 2.0.to_any());
        assert!(same == two);
    }

    /// Keys are references: a clone is the same key, another object alike
    /// is another, and an array, a function and a map are keys.
    #[test]
    fn keys() {
        let a = object();
        let alike = object();
        let list: Any = [1.0.to_any()].to_array().to_any();
        let function = ref_map(None);
        let mut m = ref_map(None);
        for (key, value) in [
            (&a, "a"),
            (&alike, "alike"),
            (&list, "list"),
            (&function, "f"),
        ] {
            m = put(&m, key, String::from_utf8(value).into());
        }
        assert!(get(&m, &a.clone()) == String::from_utf8("a").into());
        assert!(get(&m, &alike) == String::from_utf8("alike").into());
        assert!(get(&m, &list) == String::from_utf8("list").into());
        assert!(get(&m, &function) == String::from_utf8("f").into());
        assert!(get(&m, &object()) == Any::undefined());
        assert!(get(&m, &m) == Any::undefined());
    }

    /// A primitive is never a key: reading one answers `undefined`, and
    /// setting one fails.
    #[test]
    fn primitive_keys() {
        let m = put(&ref_map(None), &object(), 1.0.to_any());
        for key in [
            Any::undefined(),
            1.0.to_any(),
            String::from_utf8("k").into(),
            true.to_any(),
        ] {
            assert!(get(&m, &key) == Any::undefined());
            let args = [key, 1.0.to_any()].to_array().to_any();
            assert_throws(|| m.view().call(args), error::reference_map_key());
        }
    }

    /// Many keys, each found again, in an older map as in the newest; two
    /// maps from two empty ones hold the same key apart.
    #[test]
    fn many() {
        let keys: Vec<Any> = (0..2_000).map(|_| object()).collect();
        let mut maps = [ref_map(None)].to_vec();
        for (i, key) in keys.iter().enumerate() {
            let next = put(&maps[i], key, (i as f64).to_any());
            maps.push(next);
        }
        for (i, key) in keys.iter().enumerate() {
            assert!(get(&maps[keys.len()], key) == (i as f64).to_any());
            // the map made just before this key was set has none for it
            assert!(get(&maps[i], key) == Any::undefined());
            assert!(get(&maps[i + 1], key) == (i as f64).to_any());
        }
        let other = put(&ref_map(None), &keys[0], String::from_utf8("other").into());
        assert!(get(&other, &keys[0]) == String::from_utf8("other").into());
        assert!(get(&maps[1], &keys[0]) == 0.0.to_any());
    }

    /// A map has the `length` of its two parameters and the text it was
    /// made with, which the maps made from it keep.
    #[test]
    fn length_and_text() {
        let empty = ref_map(Some("map"));
        let next = put(&empty, &object(), 1.0.to_any());
        for m in [empty, next] {
            let f: crate::vm::Function = m.try_into().unwrap();
            assert_eq!(f.length(), 2);
            assert_eq!(f.text(), String::from_utf8("map"));
        }
        let bare: crate::vm::Function = ref_map(None).try_into().unwrap();
        assert_throws(|| bare.text(), error::function_text());
    }
}
