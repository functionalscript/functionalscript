use crate::vm::{Any, String};

pub type Property<A = crate::naive::Naive> = (String<A>, Any<A>);
