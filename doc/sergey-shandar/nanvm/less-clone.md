```rust
enum Any {
    Number(f64),
    String(Rc<[u16]>),
    Array(Rc<[Any]>)
}

enum Ref<'a> {
    Number(f64),
    String(&'a[u16]),
    Array(&'a[Any]),
}

impl Any {
    fn ref_<'a>(&'a self) -> Ref<'a>;
}
```
