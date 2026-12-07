//! Inspection must not clone a VM value, clone its heap payload, or consume it
//! merely to discover its variant. Exercise the same reads on production values
//! and on a probe that panics on transient clones or consuming unpacking.

use core::fmt::Debug;
use std::rc::Rc;

use crate::{
    sign::Sign,
    vm::{
        Any, Array, BigInt, Constructor, Function, IComplex, IContainer, IFunction, IVm, Nullish,
        Property, StaticCode, ToAny, ToArray, ToObject, Unpacked,
    },
};

struct InspectVm(Unpacked<Self>);

impl Clone for InspectVm {
    fn clone(&self) -> Self {
        panic!("inspection cloned the VM value")
    }
}

impl From<Unpacked<Self>> for InspectVm {
    fn from(value: Unpacked<Self>) -> Self {
        Self(value)
    }
}

impl IVm for InspectVm {
    type InternalString = InspectContainer<(), u16>;
    type InternalBigInt = InspectContainer<Sign, u64>;
    type InternalObject = InspectContainer<(), Property<Self>>;
    type InternalArray = InspectContainer<(), Any<Self>>;
    type InternalFunction = InspectFunction;

    fn to_unpacked(self) -> Unpacked<Self> {
        panic!("inspection consumed the VM value")
    }

    fn with_unpacked<R>(&self, f: impl FnOnce(&Unpacked<Self>) -> R) -> R {
        f(&self.0)
    }

    fn static_function(
        _: StaticCode<Self>,
        _: u32,
        frame: Array<Self>,
        _: Option<&'static str>,
    ) -> Function<Self> {
        Function::new(InspectFunction(Rc::new(frame)))
    }

    fn host_function(
        _: crate::vm::HostCode<Self>,
        _: u32,
        frame: Array<Self>,
        _: Option<&'static str>,
    ) -> Function<Self> {
        Function::new(InspectFunction(Rc::new(frame)))
    }
    fn function_with_text(
        _: StaticCode<Self>,
        _: u32,
        frame: Array<Self>,
        _: Option<crate::vm::String<Self>>,
    ) -> Function<Self> {
        Function::new(InspectFunction(Rc::new(frame)))
    }
    fn function_group<const S: usize, const N: usize>(
        _: [Any<Self>; S],
        _: [crate::vm::GroupEntry<Self>; N],
    ) -> Function<Self> {
        panic!("inspection constructed a function group")
    }
    fn group_member(_: &Self::InternalFunction, _: usize) -> Function<Self> {
        panic!("inspection selected a function group member")
    }
    fn frame(self_: &Self::InternalFunction) -> &[Any<Self>] {
        crate::vm::ContainerWrapper::internal(&*self_.0).items()
    }
}

struct InspectContainer<H, I> {
    header: H,
    items: Rc<[I]>,
}

impl<H, I> Clone for InspectContainer<H, I> {
    fn clone(&self) -> Self {
        panic!("inspection cloned a container payload")
    }
}

impl<H: PartialEq, I> IComplex<InspectVm> for InspectContainer<H, I> {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.header == other.header && Rc::ptr_eq(&self.items, &other.items)
    }
    fn address(&self) -> usize {
        Rc::as_ptr(&self.items).cast::<()>() as usize
    }
}

impl<H: Clone + PartialEq, I: Clone + Debug> IContainer<InspectVm> for InspectContainer<H, I> {
    type Header = H;
    type Item = I;
    type Items = [I];

    fn new<E>(header: H, items: impl IntoIterator<Item = Result<I, E>>) -> Result<Self, E> {
        Ok(Self {
            header,
            items: items.into_iter().collect::<Result<_, _>>()?,
        })
    }

    fn header(&self) -> &H {
        &self.header
    }

    fn items(&self) -> &[I] {
        &self.items
    }
}

impl Debug for InspectContainer<(), Property<InspectVm>> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        crate::vm::container_fmt::container_fmt(self.items.iter(), '{', '}', f)
    }
}

impl crate::vm::IObject<InspectVm> for InspectContainer<(), Property<InspectVm>> {
    fn from_properties(properties: impl IntoIterator<Item = Property<InspectVm>>) -> Self {
        Self::new_ok((), properties)
    }
    fn length(&self) -> u32 {
        self.items.len() as u32
    }
    fn property_at(&self, index: u32) -> Property<InspectVm> {
        self.items[index as usize].clone()
    }
    fn own_property(&self, key: &crate::vm::String<InspectVm>) -> Option<Any<InspectVm>> {
        self.items
            .iter()
            .rev()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.clone())
    }
}

struct InspectFunction(Rc<Array<InspectVm>>);

impl Clone for InspectFunction {
    fn clone(&self) -> Self {
        panic!("inspection cloned a function payload")
    }
}

impl IComplex<InspectVm> for InspectFunction {
    fn ptr_eq(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }
    fn address(&self) -> usize {
        Rc::as_ptr(&self.0) as usize
    }
}

impl IFunction<InspectVm> for InspectFunction {
    fn call(&self, _: &[Any<InspectVm>]) -> Result<Any<InspectVm>, Any<InspectVm>> {
        panic!("inspection called a function")
    }

    fn length(&self) -> u32 {
        0
    }

    fn text(&self) -> Option<crate::vm::String<InspectVm>> {
        None
    }
}

fn n<A: IVm>(value: f64) -> Any<A> {
    value.to_any()
}

fn function<A: IVm>() -> Any<A> {
    A::static_function(
        |_, _| panic!("inspection called a function"),
        0,
        [].to_array(),
        None,
    )
    .to_any()
}

fn inspect_each_variant<A: IVm>() {
    for (value, truthy, tag, nullish, nan, array) in [
        (Any::undefined(), false, "undefined", true, false, false),
        (Nullish::Null.to_any(), false, "object", true, false, false),
        (false.to_any(), false, "boolean", false, false, false),
        (true.to_any(), true, "boolean", false, false, false),
        (n(-0.0), false, "number", false, false, false),
        (n(f64::NAN), false, "number", false, true, false),
        (n(-1.0), true, "number", false, false, false),
        (n(f64::INFINITY), true, "number", false, false, false),
        ("".into(), false, "string", false, false, false),
        ("hello".into(), true, "string", false, false, false),
        (
            BigInt::from(0u64).to_any(),
            false,
            "bigint",
            false,
            false,
            false,
        ),
        (
            BigInt::from(1u64).to_any(),
            true,
            "bigint",
            false,
            false,
            false,
        ),
        ([].to_array().to_any(), true, "object", false, false, true),
        ([].to_object().to_any(), true, "object", false, false, false),
        (function::<A>(), true, "function", false, false, false),
    ] {
        assert_eq!(value.is_nullish(), nullish);
        assert_eq!(value.is_nan(), nan);
        assert_eq!(value.to_boolean(), truthy);
        assert_eq!(value.typeof_(), Ok(tag.into()));
        assert_eq!(value.instanceof_(Constructor::Array), Ok(array.to_any()));
        assert_eq!(!&value, Ok((!truthy).to_any()));
        // Keep using the same operand after every borrowed operation.
        assert_eq!(value.to_boolean(), truthy);
    }
}

fn inspect_equality<A: IVm>() {
    let zero = n::<A>(0.0);
    let negative_zero = n(-0.0);
    let nan = n::<A>(f64::NAN);
    let another_nan = n(f64::NAN);
    assert_eq!(zero, negative_zero);
    assert!(!zero.same_value(&negative_zero));
    assert!(zero.same_value_zero(&negative_zero));
    assert_ne!(nan, another_nan);
    assert!(nan.same_value(&another_nan));
    assert!(nan.same_value_zero(&another_nan));
    assert!(!nan.same_value_zero(&zero));

    let text: Any<A> = "hello".into();
    assert_eq!(text, "hello".into());
    assert_ne!(text, "other".into());
    assert!(text.is_str("hello"));
    assert!(!text.is_str("hell"));
    assert!(!text.same_value(&zero));

    for (value, other) in [
        ([].to_array().to_any(), [].to_array().to_any()),
        ([].to_object().to_any(), [].to_object().to_any()),
        (function::<A>(), function()),
    ] {
        assert!(PartialEq::eq(&value, &value));
        assert!(value.same_value(&value));
        assert!(value.same_value_zero(&value));
        assert_ne!(value, other);
        assert!(!value.same_value(&other));
        assert!(!value.same_value_zero(&other));
    }
}

fn inspect_defined<A: IVm>() {
    assert!(Any::<A>::undefined().defined().is_none());
    let null = Nullish::Null.to_any::<A>().defined().unwrap();
    assert!(null.is_nullish());
    let object = [].to_object().to_any::<A>().defined().unwrap();
    assert!(object.to_boolean());
}

fn inspect_debug<A: IVm>() {
    let value = n::<A>(7.0);
    assert_eq!(format!("{value:?}"), "7.0");
    assert_eq!(value, n(7.0));
    let text: Any<A> = "hello".into();
    assert_eq!(format!("{text:?}"), "\"hello\"");
    assert!(text.is_str("hello"));
    let nested: Any<A> = [text].to_array().to_any();
    assert_eq!(format!("{nested:?}"), "[\"hello\"]");
    assert!(nested.to_boolean());
    let obj = [("key".into(), n::<A>(7.0))].to_object().to_any();
    assert_eq!(format!("{obj:?}"), "{(\"key\", 7.0)}");
}

fn inspect_values<A: IVm>() {
    inspect_each_variant::<A>();
    inspect_equality::<A>();
    inspect_defined::<A>();
    inspect_debug::<A>();
}

#[test]
fn inspect_concrete_values() {
    inspect_values::<crate::naive::Naive>();
}

#[test]
fn inspection_borrows_values_and_payloads() {
    inspect_values::<InspectVm>();
}

/// This VM names no loader of its own, so a string or bigint constant is
/// copied into its container: the items the descriptor holds, in either
/// spelling, and no literal, since a copy is not the descriptor.
#[test]
fn a_constant_loads_as_a_copy_by_default() {
    use crate::vm::{ContainerWrapper, StaticBigInt, StaticString, ascii, utf16};

    static ASCII: StaticString = unsafe { ascii("ab") };
    static WIDE: StaticString = unsafe { utf16(&[0xd800, 0x61]) };
    static WORDS: StaticBigInt = unsafe { crate::vm::bigint(Sign::Negative, &[5, 1]) };

    let ascii = crate::vm::String::<InspectVm>::from_static(&ASCII);
    assert_eq!(ascii.internal().items(), [0x61, 0x62]);
    assert!(!ascii.internal().is_literal());
    let wide = crate::vm::String::<InspectVm>::from_static(&WIDE);
    assert_eq!(wide.internal().items(), [0xd800, 0x61]);

    let words = BigInt::<InspectVm>::from_static(&WORDS);
    assert_eq!(*words.internal().header(), Sign::Negative);
    assert_eq!(words.internal().items(), [5, 1]);
    assert!(!words.internal().is_literal());
}
