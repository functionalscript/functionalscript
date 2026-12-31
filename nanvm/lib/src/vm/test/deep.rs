//! What the tests of a read over a deeply nested value share: a thread whose
//! stack is far too small for a recursion that follows the nesting, and the
//! values to nest. They retain a leaked root, from when the VM destroyed a
//! value recursively; consuming a sole-owned deep value remains to be covered
//! (see `nanvm/lib/todo/array-deep-nesting.md`).

#[cfg(not(target_family = "wasm"))]
use std::thread;

use crate::vm::{Any, String, ToAny, ToArray, ToObject};

/// How deep the values nest: far past what a recursion over them survives on
/// [`STACK`], at 944 levels for the deepest of the reads that were recursive.
///
/// Miri bounds no stack and interprets every level, hundreds of times slower
/// than a native run, so under it the values are shallow: what it checks is
/// how the memory of a nested value is read and released, which a hundred
/// levels show as a hundred thousand do.
pub(crate) const DEPTH: usize = if cfg!(miri) { 100 } else { 100_000 };

/// A stack a tenth of the default's: a recursion that follows the nesting
/// overflows it within a thousand levels.
#[cfg(not(target_family = "wasm"))]
const STACK: usize = 256 * 1_024;

/// Runs `f` on a thread with [`STACK`]. WebAssembly has no threads, so there it
/// runs on the one stack, which a recursion that follows the nesting overflows
/// all the same.
pub(crate) fn small_stack(f: impl FnOnce() + Send + 'static) {
    #[cfg(target_family = "wasm")]
    f();
    #[cfg(not(target_family = "wasm"))]
    thread::Builder::new()
        .stack_size(STACK)
        .spawn(f)
        .unwrap()
        .join()
        .unwrap();
}

/// `leaf` in `depth` arrays, one inside the next.
pub(crate) fn nested_arrays(depth: usize, leaf: Any) -> Any {
    (0..depth).fold(leaf, |a, _| [a].to_array().to_any())
}

/// `leaf` in `depth` objects, one inside the next, each under the key `"a"`.
pub(crate) fn nested_objects(depth: usize, leaf: Any) -> Any {
    (0..depth).fold(leaf, |a, _| {
        [(String::from_utf8("a"), a)].to_object().to_any()
    })
}

/// Leaves `a` unreleased. Call with a clone immediately after constructing the
/// root, before any read or assertion can panic. The retained reference keeps
/// the read apart from the destruction of the root. This does not test
/// sole-owned consumption.
pub(crate) fn leak(a: Any) {
    std::mem::forget(a);
}
