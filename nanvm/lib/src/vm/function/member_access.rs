use super::Function;
use crate::vm::Ref;
use crate::vm::{Index, Number, String, ToAny, member_access::is_length};

impl Function {
    /// `self[key]`: the string key `"length"` reads the declared arity —
    /// `f.length`, the one property a function has — and every other key
    /// is `None`, for the caller (`Any::dot`) to turn into
    /// `undefined`, the same contract `Array::member_access` has.
    pub(crate) fn member_access(&self, key: crate::vm::VAny<'_>) -> Option<crate::vm::VAny<'_>> {
        match key.unpack_ref() {
            Ref::String(s) => self.named_property(s),
            _ => None,
        }
    }

    pub(crate) fn member_index(&self, key: Index) -> Option<crate::vm::VAny<'_>> {
        match key {
            Index::String(s) => self.named_property(&String::from_static(s)),
            Index::Number(_) | Index::Element(_) => None,
        }
    }

    fn named_property(&self, key: &String) -> Option<crate::vm::VAny<'_>> {
        is_length(key).then(|| crate::vm::ViewAny::unowned(Number::from(self.length()).to_any()))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Function, String, ToAny, ToArray};

    fn function(length: u32) -> Function {
        Function::static_function(|_, _| Any::undefined(), length, [].to_array(), None)
    }

    #[test]
    fn length_is_the_declared_arity() {
        assert_eq!(
            function(2)
                .member_access(String::from_utf8("length").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(2.0.to_any())
        );
        assert_eq!(
            function(0)
                .member_access(String::from_utf8("length").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(0.0.to_any())
        );
    }

    #[test]
    fn every_other_key_is_none() {
        let f = function(2);
        assert_eq!(
            f.member_access(String::from_utf8("a").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            None
        );
        assert_eq!(
            f.member_access(0.0.to_any().view())
                .map(crate::vm::ViewAny::to_any),
            None
        );
        let key: Any = Any::undefined();
        assert_eq!(
            f.member_access(key.view()).map(crate::vm::ViewAny::to_any),
            None
        );
    }
}
