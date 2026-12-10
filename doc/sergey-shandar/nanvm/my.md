```rs
#[repr(transparent)]
struct Any(u64);

impl Clone for Any {
    // ...
}

impl Any {
    fn tryString(&self) -> Option<String> {
        if ... {
            Some(String(self.clone().0)) // add_ref
        }
        None()
    }
}

#[repr(transparent)]
struct String(u64);

let a: Any = ...

if let Some(s) = a.tryString() {
    s // < String
}
```

```rs
subtype Any of u64;



impl Any {
    fn isString(&self) -> self is String {
        if ... {
            true
        }
        false
    }
}

subtype String of Any;

let a: Any = ...

if a.isString() {
    a // < String
}
```
