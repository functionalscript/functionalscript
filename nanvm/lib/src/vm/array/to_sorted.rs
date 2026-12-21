use super::{Array, create::create};
use crate::vm::{Any, String, Values, ViewAny, ViewFunction};

/// An element beside its `ToString`, the key the default order sorts by.
type Keyed<'a> = (String, ViewAny<'a>);

impl Array {
    /// `Array.prototype.toSorted(compare)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.tosorted>) over a
    /// comparator already checked: a new array of the elements in a stable
    /// order. `undefined` elements go last, in their order, and are never
    /// compared.
    ///
    /// With no comparator, elements compare by their `ToString` as UTF-16
    /// code units, so `[10, 9, 1]` sorts `[1, 10, 9]`; each element is
    /// converted once rather than once per comparison, which nothing pure
    /// can tell apart but for which of several throws surfaces. ECMAScript
    /// leaves the order of the comparisons to the engine, so this is not a
    /// deviation; V8 converts lazily inside each comparison, and so throws a
    /// different one of several throws, `"b"` for two elements throwing
    /// `"a"` and `"b"`, where this throws `"a"`. Matching it would mean
    /// copying V8's comparison order, that is its sort algorithm, for a
    /// difference only a throwing `toString` can show, so it is left. Fewer than
    /// two elements that are not `undefined` are never compared, so they are
    /// not converted either: a lone one whose conversion throws is copied,
    /// beside any number of `undefined`s. With a comparator, `a`
    /// goes after `b` when `ToNumber(compare(a, b))` is above zero, `NaN`
    /// counting as zero and a bigint answer throwing as `ToNumber` does.
    ///
    /// A comparator's first throw stops the stable merge sort. If the
    /// comparator is inconsistent, ECMAScript leaves the order to the engine.
    pub(crate) fn to_sorted(&self, compare: Option<ViewFunction<'_>>) -> Array {
        let (defined, undefined): (Vec<_>, Vec<_>) = self
            .as_slice()
            .iter()
            .map(Any::view)
            .partition(|v| !v.is_undefined());
        let sorted = match compare {
            None if defined.len() < 2 => defined,
            None => {
                let keyed: Vec<Keyed> = defined
                    .into_iter()
                    .map(|v| (v.to_any().to_string(), v))
                    .collect();
                merge_sort(keyed, &|a, b| a.0 > b.0)
                    .into_iter()
                    .map(|(_, v)| v)
                    .collect()
            }
            Some(f) => merge_sort(defined, &|a, b| {
                f64::from(f.call_args(Values::new(&[*a, *b])).to_number()) > 0.0
            }),
        };
        let len = (sorted.len() + undefined.len()) as u64;
        create(
            len,
            sorted.into_iter().chain(undefined).map(ViewAny::to_any),
        )
    }
}

/// A stable merge sort under `after`, which answers whether its
/// first argument goes after its second: the halves are merged taking the
/// right one's element only when the left one's goes after it, so equal
/// elements keep their order.
fn merge_sort<T>(mut items: Vec<T>, after: &impl Fn(&T, &T) -> bool) -> Vec<T> {
    if items.len() <= 1 {
        return items;
    }
    let right = items.split_off(items.len() / 2);
    let (left, right) = (merge_sort(items, after), merge_sort(right, after));
    let mut merged = Vec::with_capacity(left.len() + right.len());
    let mut left = left.into_iter().peekable();
    let mut right = right.into_iter().peekable();
    while let (Some(a), Some(b)) = (left.peek(), right.peek()) {
        merged.push(if after(a, b) {
            right.next().unwrap()
        } else {
            left.next().unwrap()
        });
    }
    merged.extend(left);
    merged.extend(right);
    merged
}

#[cfg(test)]
mod tests {
    use super::merge_sort;
    use crate::vm::String;
    use crate::vm::test::function::throws;
    use crate::{
        common::sized_index::SizedIndex,
        vm::{Any, Array, ToAny, ToArray, ToObject, test::assert_throws, throw},
    };

    /// Fewer than two defined elements are never compared, so never
    /// converted: `[x, undefined].toSorted()` answers even where `x`'s own
    /// `toString` throws, and `[x, x].toSorted()` throws it.
    #[test]
    fn a_lone_element_is_not_converted() {
        let f: Any = throws(String::from_utf8("boom").into());
        let x = || {
            [(String::from_utf8("toString"), f.clone())]
                .to_object()
                .to_any()
        };
        let lone: Array = [x(), Any::undefined()].to_array();
        assert_eq!(lone.to_sorted(None).length(), 2);
        let pair: Array = [x(), x()].to_array();
        assert_throws(|| pair.to_sorted(None), String::from_utf8("boom").into());
    }

    #[test]
    fn stable() {
        let items = vec![(1, 'a'), (0, 'b'), (1, 'c'), (0, 'd')];
        let sorted = merge_sort(items, &|a, b| a.0 > b.0);
        assert_eq!(sorted, vec![(0, 'b'), (0, 'd'), (1, 'a'), (1, 'c')]);
    }

    #[test]
    fn first_throw_stops_the_sort() {
        assert_throws(
            || {
                merge_sort([2, 1, 3].to_vec(), &|a, b| {
                    if *a == 3 || *b == 3 {
                        throw(3.0.to_any())
                    }
                    a > b
                })
            },
            3.0.to_any(),
        );
        assert!(merge_sort::<i32>(Vec::new(), &|_, _| unreachable!()).is_empty());
    }
}
