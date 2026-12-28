use super::{Array, create::create};
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Function, ViewAny},
};

impl Array {
    /// `Array.prototype.flat(depth)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.flat>) over a depth
    /// already converted: a new array with every element that is an array
    /// spliced in, recursively, to `depth` levels. `f64::INFINITY` flattens
    /// fully, and a depth of `0` or less copies. A result past the length
    /// limit is the `RangeError` [`create`] throws, counted before anything
    /// is built.
    ///
    /// Nesting is walked on a heap stack. A consuming wrapper can overflow when it releases a sole-owned deep
    /// receiver. See `nanvm/lib/todo/array-deep-nesting.md`.
    pub(crate) fn flat(&self, depth: f64) -> Array {
        let len = flat_length(self.as_slice().iter(), depth);
        create(len, built(|| flatten(self.as_slice().iter(), depth)))
    }

    /// `Array.prototype.flatMap(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.flatmap>): `map` and
    /// then one level of `flat` — an answer that is an array is spliced in,
    /// its own elements as they are, and any other answer appended.
    pub(crate) fn flat_map(&self, f: &Function) -> Array {
        let answers: Vec<Any> = (0..self.length()).map(|i| self.visit(f, i)).collect();
        let len = flat_length(ViewAny::slice(&answers).iter(), 1.0);
        create(
            len,
            built(|| {
                let mut out = Vec::with_capacity(answers.len());
                for answer in answers {
                    match answer.typed_ref::<Array>() {
                        Some(a) => out.extend(a.as_slice().iter().map(|v| v.keep())),
                        None => out.push(answer),
                    }
                }
                out
            }),
        )
    }
}

/// The elements `build` answers, built on the first `next`, so none are
/// built when [`create`] refuses the length without iterating.
fn built(build: impl FnOnce() -> Vec<Any>) -> impl Iterator<Item = Any> {
    std::iter::once(build).flat_map(|build| build())
}

/// One array being walked: what is left of it and the `depth` it is
/// flattened to.
type Walk<'a> = (core::slice::Iter<'a, ViewAny<'a>>, f64);

/// The length [`flatten`] would answer, counted without building it. An
/// array whose own elements are not flattened further counts as its
/// length, so wide sharing costs one step per reference, and the count
/// stops as soon as it is past the limit.
///
/// The arrays being walked are a stack on the heap, so a nesting of any depth
/// is counted in constant stack.
fn flat_length<'a>(items: core::slice::Iter<'a, ViewAny<'a>>, depth: f64) -> u64 {
    const PAST: u64 = u32::MAX as u64 + 1;
    let mut stack: Vec<Walk<'a>> = vec![(items, depth)];
    let mut n: u64 = 0;
    while let Some((items, depth)) = stack.last_mut() {
        let depth = *depth;
        match items.next() {
            None => {
                stack.pop();
            }
            Some(item) => match item.typed_ref::<Array>() {
                Some(a) if depth > 1.0 => stack.push((a.as_slice().iter(), depth - 1.0)),
                Some(a) if depth > 0.0 => n += u64::from(a.length()),
                _ => n += 1,
            },
        }
        if n >= PAST {
            return PAST;
        }
    }
    n
}

/// `FlattenIntoArray`: each item, or, for an item that is an array while
/// `depth` is above zero, its own elements flattened one level less, on a
/// heap stack like [`flat_length`].
fn flatten<'a>(items: core::slice::Iter<'a, ViewAny<'a>>, depth: f64) -> Vec<Any> {
    let mut stack: Vec<Walk<'a>> = vec![(items, depth)];
    let mut out = Vec::new();
    while let Some((items, depth)) = stack.last_mut() {
        let depth = *depth;
        match items.next() {
            None => {
                stack.pop();
            }
            Some(item) => match item.typed_ref::<Array>() {
                Some(a) if depth > 0.0 => stack.push((a.as_slice().iter(), depth - 1.0)),
                _ => out.push(item.keep()),
            },
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray, error, test::assert_throws};

    /// `[1, [2, [3]]]`.
    fn nested() -> Array {
        let three: Any = [3.0.to_any()].to_array().to_any();
        let two: Any = [2.0.to_any(), three].to_array().to_any();
        [1.0.to_any(), two].to_array()
    }
    fn length(a: Array) -> usize {
        a.into_iter().count()
    }

    #[test]
    fn to_a_depth() {
        assert_eq!(length(nested().flat(0.0)), 2);
        assert_eq!(length(nested().flat(-1.0)), 2);
        assert_eq!(length(nested().flat(1.0)), 3);
        assert_eq!(length(nested().flat(f64::INFINITY)), 3);
        let flat: Vec<Any> = nested().flat(f64::INFINITY).into_iter().collect();
        assert_eq!(flat, vec![1.0.to_any(), 2.0.to_any(), 3.0.to_any()]);
    }

    /// 2¹⁶ references to one array of 2¹⁶ elements flatten to 2³², one
    /// past the limit: refused, and counted without building a thing.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn too_long_is_refused_before_it_is_built() {
        let wide: Any = (0..1u32 << 16).map(|_| 0.0.to_any()).to_array().to_any();
        let shared: Array = (0..1u32 << 16).map(|_| wide.clone()).to_array();
        assert_throws(|| shared.flat(1.0), error::array_too_long());
        assert_eq!(length(shared.flat(0.0)), 1 << 16);
    }

    /// An array nested far past the stack flattens: a chain of single-element
    /// arrays around a number is that number, and a number at every level
    /// comes out in order.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn flattens_a_deeply_nested_array() {
        use crate::vm::{
            Nullish,
            test::deep::{DEPTH, leak, nested_arrays, small_stack},
        };
        small_stack(|| {
            let chain = nested_arrays(DEPTH, 7.0.to_any());
            leak(chain.clone());
            let flat = Array::try_from(chain.clone()).unwrap().flat(f64::INFINITY);
            assert_eq!(flat.into_iter().collect::<Vec<_>>(), [7.0.to_any()]);
            // To a depth the walk stops at the chain's `depth`th array.
            let two = Array::try_from(chain.clone()).unwrap().flat(2.0);
            assert_eq!(length(two), 1);

            let every = (0..DEPTH).rev().fold(Nullish::Null.to_any(), |inner, i| {
                [(i as f64).to_any(), inner].to_array().to_any()
            });
            leak(every.clone());
            let flat = Array::try_from(every.clone()).unwrap().flat(f64::INFINITY);
            let items: Vec<Any> = flat.into_iter().collect();
            assert_eq!(items.len(), DEPTH + 1);
            assert_eq!(items[0], 0.0.to_any());
            assert_eq!(items[DEPTH - 1], ((DEPTH - 1) as f64).to_any());
            assert_eq!(items[DEPTH], Nullish::Null.to_any());
        });
    }
}
