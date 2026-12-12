use crate::vm::{Array, BigInt, Function, Number, Object, String, nullish::Nullish};

pub trait Dispatch: Sized {
    type Result;
    fn nullish(self, v: Nullish) -> Self::Result;
    fn bool(self, v: bool) -> Self::Result;
    fn number(self, v: Number) -> Self::Result;
    fn string(self, v: String) -> Self::Result;
    fn bigint(self, v: BigInt) -> Self::Result;
    fn object(self, v: Object) -> Self::Result;
    fn array(self, v: Array) -> Self::Result;
    fn function(self, v: Function) -> Self::Result;
}
