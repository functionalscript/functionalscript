mod container;
mod object;
mod string;

pub(super) use object::Object;
pub(super) use string::String;

pub(super) type Array = container::Container<(), crate::vm::Any>;
pub(super) type BigInt = container::Container<crate::sign::Sign, u64>;
