use core::marker::PhantomData;

// |          |       | Drop |Comment                 |
// |----------|-------|------|------------------------|
// | SAny     | 0     |      |                        |
// | DAny     | 1     | yes  |                        |
// | VAny<'a> | 0,2   |      |                        |
// | EAny<'a> | 0,1,2 | yes  |can contained moved data|

enum Type {
    Static = 0,
    Dyn = 1,
    Ref = 2,
}

struct Any<'a> {
    info: Type,
    len: u32,
    ptr: *const u64,
    _x: PhantomData<&'a u8>,
}

impl Any<'static> {
    const fn new(r: &'static [u64]) -> Self {
        Self {
            info: Type::Static,
            len: r.len() as u32,
            ptr: r.as_ptr(),
            _x: PhantomData,
        }
    }
}

type StaticAny = Any<'static>;

unsafe impl Sync for Any<'static> {}

#[cfg(test)]
mod tests {
    use super::*;

    static Y: StaticAny = StaticAny::new(&[0, 1, 2]);

    #[test]
    fn it_works() {
        assert_eq!(2+2, 4);
    }
}
