use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array},
};

impl SizedIndex<u32> for Array {
    type Output = Any;

    fn length(&self) -> u32 {
        self.0.length()
    }

    fn item(&self, index: u32) -> Any {
        self.item(index).to_any()
    }
}
