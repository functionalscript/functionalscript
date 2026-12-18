use core::marker::PhantomData;

// Now every type is a subset, which allow to make transmute (aka reinterpret_cast) a pointer to Any.
// Other types (String, Object, Array, value types, etc. also can be seen as subtypes).
// It is similar to TypeScript type-narrowing w/o converting the whole value
//
// |          |     | Drop |Comment |
// |----------|-----|------|--------|
// | SAny     | 0   |      |        |
// | DAny     | 0,1 | yes  |        |
// | VAny<'a> | 0,1 |      |        |
//
// - 0b00 - static reference
// - 0b01 - ownership or local reference

#[derive(Clone, Copy)]
struct Internal {
    dynamic: bool,
    // type_: Type // string, object,
    index: u8,
    len: u32,
    ptr: *const DAny,
}

// Static

#[repr(transparent)]
#[derive(Clone, Copy)]
struct SAny(Internal);

impl SAny {
    const fn new(r: &'static [SAny]) -> Self {
        Self(Internal {
            dynamic: false,
            index: 0,
            len: r.len() as u32,
            ptr: r.as_ptr() as *const DAny,
        })
    }
    const fn dany(self) -> DAny {
        DAny(self.0)
    }
    const fn vany(self) -> VAny<'static> {
        VAny(self.0, PhantomData)
    }
    const fn ascii<const N: usize>(x: &[u8; N]) -> Self {
        Self(Internal {
            dynamic: false,
            index: 0,
            len: N as u32,
            ptr: x.as_ptr() as *const DAny,
        })
    }
}

unsafe impl Sync for SAny {}

// Dyn 2666.33

#[repr(transparent)]
struct DAny(Internal);

impl DAny {
    const fn vany<'a>(&'a self) -> VAny<'a> {
        VAny(self.0, PhantomData)
    }
}

impl Clone for DAny {
    fn clone(&self) -> Self {
        if self.0.dynamic {
            // should increment a counter
        }
        Self(self.0)
    }
}

impl Drop for DAny {
    fn drop(&mut self) {
        if self.0.dynamic {
            // should drop a counter and destroy if the counter is zero
        }
    }
}

//

#[repr(transparent)]
#[derive(Clone, Copy)]
struct VAny<'a>(Internal, PhantomData<&'a u8>);

impl<'a> VAny<'a> {
    fn dany(self) -> DAny {
        if self.0.dynamic {
            // increment a counter because Local doesn't own
        }
        DAny(self.0)
    }
}

//

// static X: [u8;10] = *b"0123456789";

static L: SAny = SAny::ascii(b"0123456789");

#[cfg(test)]
mod tests {
    use super::*;

    static Y: SAny = SAny::new(&[SAny::new(&[])]);

    #[test]
    fn it_works() {
        let _d = Y.dany();
    }
}
