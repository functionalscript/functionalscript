use super::Object;
use crate::vm::{String, VAny};

impl Object {
    /// Test the key without cloning or loading the property's value.
    pub(crate) fn has_own_property(&self, key: &String) -> bool {
        self.0.has_own_property(key)
    }

    /// `Object.getOwnPropertyDescriptor(self, key)?.value` — a flat lookup
    /// by key, with no getter invocation and no prototype chain to walk.
    /// `nanvm-lib` objects have no `__proto__`/prototype chain at all, so
    /// this is simply what property lookup already is here — there is no
    /// second, chain-walking accessor for this to differ from. `None` is
    /// "no such own property", distinct from `Some` of a present
    /// `undefined`, which `Any::has_entry` tells apart where `Any::entry`
    /// answers `undefined` for both; a caller that wants the value itself
    /// uses this.
    ///
    /// Searches from the *last* entry backward: an object's property list
    /// is never deduplicated on construction (`fjs/edag/module.f.js`'s own
    /// comment on `'{}'`: "duplicate keys are allowed with the later entry
    /// winning"), so the last-written entry for a repeated key is the one
    /// a lookup must answer with, not the first.
    ///
    /// ```
    /// use nanvm_lib::vm::{Any, Object, String, ToObject};
    /// fn own_property_test() {
    ///     let o: Object = [(String::from_utf8("a"), Any::undefined())].to_object();
    ///     assert_eq!(o.own_property(&String::from_utf8("a")).map(|v| v.to_any()), Some(Any::undefined()));
    ///     assert_eq!(o.own_property(&String::from_utf8("b")), None);
    /// }
    ///
    /// own_property_test();
    /// ```
    pub fn own_property<'a>(&'a self, key: &String) -> Option<VAny<'a>> {
        self.0.own_property(key)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Object, String, ToAny, ToObject};

    type T = Object;

    fn key(s: &str) -> String {
        String::from_utf8(s)
    }

    #[test]
    fn finds_present_property() {
        let obj: T = [(key("a"), 7.0.to_any())].to_object();
        assert_eq!(
            obj.own_property(&key("a")).map(crate::vm::ViewAny::to_any),
            Some(7.0.to_any())
        );
    }

    #[test]
    fn missing_property_is_none() {
        let obj: T = [].to_object();
        assert_eq!(
            obj.own_property(&key("a")).map(crate::vm::ViewAny::to_any),
            None
        );
    }

    #[test]
    fn distinguishes_keys() {
        let obj: T = [(key("a"), 1.0.to_any()), (key("b"), 2.0.to_any())].to_object();
        assert_eq!(
            obj.own_property(&key("a")).map(crate::vm::ViewAny::to_any),
            Some(1.0.to_any())
        );
        assert_eq!(
            obj.own_property(&key("b")).map(crate::vm::ViewAny::to_any),
            Some(2.0.to_any())
        );
        assert_eq!(
            obj.own_property(&key("c")).map(crate::vm::ViewAny::to_any),
            None
        );
    }

    #[test]
    fn empty_object_has_no_properties() {
        let obj: T = [].to_object();
        assert_eq!(
            obj.own_property(&key("toString"))
                .map(crate::vm::ViewAny::to_any),
            None
        );
    }

    #[test]
    fn later_duplicate_key_wins() {
        // `{ a: 1, a: 2 }.a` is `2` in JS — an object's property list is
        // never deduplicated on construction, so the lookup itself has to
        // prefer the last entry rather than the first.
        let obj: T = [(key("a"), 1.0.to_any()), (key("a"), 2.0.to_any())].to_object();
        assert_eq!(
            obj.own_property(&key("a")).map(crate::vm::ViewAny::to_any),
            Some(2.0.to_any())
        );
    }
}
