use super::Object;
use crate::vm::Ref;
use crate::vm::{Index, member_access::property_name};

impl Object {
    /// `self[key]`: a `String` key is looked up as `own_property` already
    /// does — no prototype chain, last-duplicate-wins. A `Number` key is
    /// stringified first (`ToString(number)`, via the same helper
    /// `Primitive::into_string` uses), since a plain object does *not*
    /// special-case a numeric-looking key the way `Array`/`String` do:
    /// `{0:'a'}[0]` and `{0:'a'}['0']` must agree, because both spellings
    /// name the same own property, `"0"` — and every `Object` can only
    /// ever *have* a `String` own property in the first place,
    /// `Property` (`vm/object/property.rs`) being `(String, Any)`,
    /// so `"0"` is exactly the key form any real `{0:'a'}` was already
    /// built with. Every other key is `None`, for the caller
    /// (`Any::dot`) to turn into `undefined`: `.`/`[]`'s key is a
    /// `number | string` by the EDAG's own schema, so accepting both here
    /// is the contract. `Any::entry` reaches `own_property` by another
    /// road, converting any key to a `String` first, as
    /// `Object.getOwnPropertyDescriptor` does.
    pub(crate) fn member_access(&self, key: crate::vm::VAny<'_>) -> Option<crate::vm::VAny<'_>> {
        match key.unpack_ref() {
            Ref::Number(n) => self.member_index(Index::Number(n)),
            Ref::String(s) => self.own_property(s),
            _ => None,
        }
    }

    /// The same read for a key the compiler resolved, by the name an
    /// object knows the key by.
    pub(crate) fn member_index(&self, key: Index) -> Option<crate::vm::VAny<'_>> {
        self.own_property(&property_name(key))
    }
}

#[cfg(test)]
mod tests {
    use super::Object;
    use crate::vm::{String, ToAny, ToObject};

    fn key(s: &str) -> crate::vm::String {
        String::from_utf8(s)
    }

    #[test]
    fn string_key_reads_matching_property() {
        let obj: Object = [(key("a"), 1.0.to_any())].to_object();
        assert_eq!(
            obj.member_access(String::from_utf8("a").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(1.0.to_any())
        );
    }

    #[test]
    fn string_key_with_no_match_is_none() {
        let obj: Object = [(key("a"), 1.0.to_any())].to_object();
        assert_eq!(
            obj.member_access(String::from_utf8("b").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            None
        );
    }

    /// `{0:'a'}[0]` and `{0:'a'}['0']` must read the same property: a
    /// plain object has no separate "array index" key space, unlike
    /// `Array`/`String`.
    #[test]
    fn numeric_key_reads_the_stringified_property() {
        let obj: Object = [(key("0"), String::from_utf8("a").into())].to_object();
        assert_eq!(
            obj.member_access(0.0.to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(String::from_utf8("a").into())
        );
    }

    /// `-0` stringifies to `"0"`, same as everywhere else `ToString`
    /// applies to a number.
    #[test]
    fn negative_zero_key_reads_the_same_property_as_zero() {
        let obj: Object = [(key("0"), String::from_utf8("a").into())].to_object();
        assert_eq!(
            obj.member_access((-0.0f64).to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(String::from_utf8("a").into())
        );
    }

    #[test]
    fn numeric_key_with_no_matching_property_is_none() {
        let obj: Object = [(key("0"), String::from_utf8("a").into())].to_object();
        assert_eq!(
            obj.member_access(1.0.to_any().view())
                .map(crate::vm::ViewAny::to_any),
            None
        );
    }

    /// A key that reaches `Object::member_access` as anything but a
    /// `Number` or `String` is outside the EDAG's own `index` schema
    /// (`number | string`); treated as no match rather than a panic, the
    /// same defensive default `Array`/`String::member_access` use.
    #[test]
    fn unrelated_key_type_is_none() {
        let obj: Object = [(key("true"), String::from_utf8("a").into())].to_object();
        assert_eq!(
            obj.member_access(true.to_any().view())
                .map(crate::vm::ViewAny::to_any),
            None
        );
    }
}
