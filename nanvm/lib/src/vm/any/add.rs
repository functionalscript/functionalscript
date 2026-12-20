use std::ops::Add;

use crate::vm::{Any, Ref, ToAny, numeric::Numeric, primitive::Primitive};

impl Add for Any {
    type Output = Self;

    fn add(self, rhs: Self) -> Self::Output {
        if let (Ref::Number(a), Ref::Number(b)) = (self.unpack_ref(), rhs.unpack_ref()) {
            return (a + b).to_any();
        }
        let lhs = self.to_primitive(None);
        let rhs = rhs.to_primitive(None);
        let concat = matches!(&lhs, Primitive::String(_)) || matches!(&rhs, Primitive::String(_));
        let lhs: Any = lhs.into();
        let rhs: Any = rhs.into();
        if concat {
            return (lhs.to_string() + rhs.to_string()).to_any();
        }
        lhs.numeric_op(rhs, Numeric::add)
    }
}

impl Add for crate::vm::ViewAny<'_> {
    type Output = Any;

    fn add(self, rhs: Self) -> Any {
        use crate::common::sized_index::SizedIndex;
        use crate::vm::{error, throw};
        match (self.unpack_ref(), rhs.unpack_ref()) {
            (Ref::Number(a), Ref::Number(b)) => return (a + b).to_any(),
            (Ref::String(a), Ref::String(b)) if !a.is_empty() && !b.is_empty() => {
                return a.concat(b).to_any();
            }
            _ => {}
        }
        let left = self
            .primitive()
            .unwrap_or_else(|| throw(error::function_text()));
        let right = rhs
            .primitive()
            .unwrap_or_else(|| throw(error::function_text()));
        match (left.unpack_ref(), right.unpack_ref()) {
            (Ref::String(a), Ref::String(_)) if a.is_empty() => right.into_owned(),
            (Ref::String(_), Ref::String(b)) if b.is_empty() => left.into_owned(),
            (Ref::String(a), Ref::String(b)) => a.concat(b).to_any(),
            (Ref::String(a), _) => a.concat(&right.view().string_value()).to_any(),
            (_, Ref::String(b)) => left.view().string_value().concat(b).to_any(),
            _ => left
                .view()
                .numeric_op(right.view(), Numeric::add, |a, b| a.add(b)),
        }
    }
}
