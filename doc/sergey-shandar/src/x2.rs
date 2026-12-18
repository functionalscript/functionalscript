use core::marker::PhantomData;

// Now every type is a subset, which allow to make transmute (aka reinterpret_cast) a pointer to Any.
// Other types (String, Object, Array, value types, etc. also can be seen as subtypes).
// It is similar to TypeScript type-narrowing w/o converting the whole value
//
// |          |       | Drop |Comment |
// |----------|-------|------|--------|
// | SAny     | 0     |      |        |
// | DAny     | 0,1   | yes  |        |
// | VAny<'a> | 0, ,2 |      |        |
// | EAny<'a> | 0,1,2 | yes  |        |
//
// - 0b00 - static reference
// - 0b01 - ownership
// - 0b10 - local reference
//
// EAny can be used as a function result, also as an argument.
//
// fn f<'a>(args: &[EAny<'a>]) -> EAny<'a>
//
// For example:
//
// JS: `const f = (a, b, c) => a === 0 ? b : c`
//
// ```
// fn f<'a>(args: &[EAny<'a>]) -> EAny<'a> {
//     if args[0] === Any(0) then { args[1] } else { args[2] }
// }
// ```
//
// Path:
// 1. Static strings and bigint
// 2. investigate why it's slower to compile
// 3. try EAny as a result,
// 4. try EAny as an argument.

#[derive(Clone, Copy, PartialEq)]
enum Ownership {
    StaticRef = 0,
    Own = 1,
    LocalRef = 2,
}

#[derive(Clone, Copy)]
struct Internal {
    own: Ownership,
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
            own: Ownership::StaticRef,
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
            own: Ownership::StaticRef,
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
    fn vany_ref<'a>(&'a self) -> VAny<'a> {
        let mut x = self.0;
        if x.own == Ownership::Own {
            x.own = Ownership::LocalRef
        }
        VAny(x, PhantomData)
    }
    fn vany<'a>(self) -> VAny<'a> {
        VAny(self.0, PhantomData) // make sure no `self.Drop` is called
    }
}

impl Clone for DAny {
    fn clone(&self) -> Self {
        if self.0.own == Ownership::Own {
            // should increment a counter
        }
        Self(self.0)
    }
}

impl Drop for DAny {
    fn drop(&mut self) {
        if self.0.own == Ownership::Own {
            // should drop a counter and destroy if the counter is zero
        }
    }
}

//

struct EAny<'a>(Internal, PhantomData<&'a u8>);

#[repr(transparent)]
#[derive(Clone, Copy)]
struct VAny<'a>(Internal, PhantomData<&'a u8>);

impl<'a> VAny<'a> {
    fn dany(self) -> DAny {
        let mut x = self.0; // make sure no `self.drop()` is called!
        if x.own == Ownership::LocalRef {
            x.own = Ownership::Own;
            // increment a counter because Local doesn't own
        }
        DAny(x)
    }
    fn dany_ref(&self) -> DAny {
        let mut x = self.0;
        if x.own == Ownership::LocalRef {
            x.own = Ownership::Own;
        }
        if x.own == Ownership::Own {
            // increment a counter
        }
        DAny(x)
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
