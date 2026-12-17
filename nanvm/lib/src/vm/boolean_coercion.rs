use crate::vm::Ref;
use crate::{common::sized_index::SizedIndex, vm::ViewAny};

impl ViewAny<'_> {
    /// Coerces the value to a `bool`. Unlike number and string coercion,
    /// this never fails — `ToBoolean` inspects the operand's type directly and
    /// never calls `ToPrimitive`, so there is nothing here that can throw.
    /// <https://tc39.es/ecma262/#sec-toboolean>
    ///
    /// This is equivalent to `!!x` in JavaScript.
    #[inline]
    pub fn to_boolean(self) -> bool {
        match self.unpack_ref() {
            Ref::Nullish(_) => false,
            Ref::Boolean(v) => v,
            Ref::Number(v) => !v.is_nan() && v != 0.into(),
            Ref::String(v) => !v.is_empty(),
            Ref::BigInt(v) => !v.is_zero(),
            Ref::Object(_) | Ref::Array(_) | Ref::Function(_) => true,
        }
    }
}
