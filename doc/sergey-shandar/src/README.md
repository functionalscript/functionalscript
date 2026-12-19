# Different Types Of Any

## 64-bit

`64 - 11 = 53`

```rs
type Internal = u64;

#[repr(transparent)]
#[derive(Copy, Clone)]
struct View<'a>(Internal, PhantomData<'a>);

type Static = View<'static>;

#[repr(transparent)]
struct Any(Internal);
```

## Types

|     |           |
|-----|-----------|
|`000`|`number`   |
|`001`|`bool`     |
|`010`|`undefined`|
|`011`|`array`    |
|`100`|`string`   |
|`101`|`bigint`   |
|`110`|`function` |
|`111`|`object`   |

## Format

3. `d111_1111_1111_dttt`
2. `vvvv_vvvv_vvvv_vvvv`
1. `vvvv_vvvv_vvvv_vvvv`
0. `vvvv_vvvv_vvvv_vvvv`

- `v` - a value
- `dd` - if `dd = 11`, it is a dynamic pointer
- `ttt` - a type

```rs
const fn is_dynamic_ptr(v: u64) -> bool {
    v & 0xFFF8_0000_0000_0000 == 0xFFF8_0000_0000_0000
}

const fn ptr(v: u64) -> *const u8 {
    (v & 0x0000_FFFF_FFFF_FFFF) as *const u8
}

const fn add_ref(v: u64);
const fn release(v: u64);

impl Clone for Any {
    fn clone(&self) -> Self {
        if is_dynamic_pointer(self.0) {
            add_ref(p)
        }
        Self(self.0)
    }
}

impl Drop for Any {
    fn drop(&mut self) {
        if is_dynamic_pointer(self.0) {
            release(p)
        }
    }
}
```
