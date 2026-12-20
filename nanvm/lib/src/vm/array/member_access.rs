use super::Array;
use crate::vm::{
    Index, String,
    member_access::{indexed_entry, indexed_member_access, indexed_read},
};

impl Array {
    /// `self[key]` by the indexed-receiver rule
    /// (`vm/member_access.rs`'s `indexed_member_access`): an index reads
    /// the element.
    pub(crate) fn member_access(&self, key: crate::vm::VAny<'_>) -> Option<crate::vm::VAny<'_>> {
        indexed_member_access(self, key, Self::item)
    }

    pub(crate) fn member_index(&self, key: Index) -> Option<crate::vm::VAny<'_>> {
        indexed_read(self, key, Self::item)
    }

    /// The element a canonical index string names
    /// (`vm/member_access.rs`'s `indexed_entry`): what the `entry` helper
    /// (`Any::entry`) reads of an array.
    pub(crate) fn entry(&self, key: &String) -> Option<crate::vm::VAny<'_>> {
        indexed_entry(self, key, Self::item)
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{String, ToAny, ToArray};

    /// An index, as a number or as its canonical string, as a member or as
    /// an entry, reads the element itself. Which keys are indices is
    /// `vm/member_access.rs`'s rule, tested there.
    #[test]
    fn index_reads_element() {
        let a: Array = [10.0.to_any(), 20.0.to_any()].to_array();
        assert_eq!(
            a.member_access(1.0.to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(20.0.to_any())
        );
        assert_eq!(
            a.member_access(String::from_utf8("1").to_any().view())
                .map(crate::vm::ViewAny::to_any),
            Some(20.0.to_any())
        );
        assert_eq!(
            a.entry(&String::from_utf8("1"))
                .map(crate::vm::ViewAny::to_any),
            Some(20.0.to_any())
        );
    }
}
