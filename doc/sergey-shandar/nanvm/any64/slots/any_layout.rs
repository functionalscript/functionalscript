use nanvm_demos::{load, perform, samples};
use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, BigInt, Function, GroupEntry, String, ToAny, ToArray, VAny, Values},
};
use std::{hint::black_box as bb, time::Instant};

fn measure<T>(name: &str, runs: usize, units: usize, mut work: impl FnMut() -> T) {
    bb(work());
    let start = Instant::now();
    for _ in 0..runs {
        bb(work());
    }
    println!(
        "{},{},{:.5}",
        size_of::<Any>() * 8,
        name,
        start.elapsed().as_secs_f64() * 1e9 / (runs * units) as f64
    );
}

fn main() {
    eprintln!(
        "Any {} VAny {} Option<Any> {} Option<VAny> {}",
        size_of::<Any>(),
        size_of::<VAny>(),
        size_of::<Option<Any>>(),
        size_of::<Option<VAny>>()
    );
    let sort = load(samples::sort::module).unwrap();
    let collatz = load(samples::collatz::module).unwrap();
    measure("sort", 1, 1, || {
        assert_eq!(
            perform(&sort).unwrap(),
            b"sorted 100000 integers: smallest 1, largest 2147477497\n"
        )
    });
    measure("collatz", 1, 1, || {
        assert_eq!(
            perform(&collatz).unwrap(),
            b"the longest Collatz chain below 30000 starts at 26623 and takes 307 steps\n"
        )
    });
    if std::env::var_os("DEMOS_ONLY").is_some() {
        return;
    }
    let n = 1 << 20;
    let numbers: Vec<Any> = (0..n).map(|i| Any::from(i as f64)).collect();
    measure("clone_numbers", 12, n, || bb(&numbers).clone());
    measure("sum_any", 1, n, || {
        let sum = bb(&numbers)
            .iter()
            .fold(Any::from(0.), |a, b| a + b.clone());
        assert_eq!(sum, Any::from((n * (n - 1) / 2) as f64));
    });
    measure("sum_views", 2, n, || {
        let sum = bb(&numbers)
            .iter()
            .fold(Any::from(0.), |a, b| a.view() + b.view());
        assert_eq!(sum, Any::from((n * (n - 1) / 2) as f64));
    });
    let views: Vec<VAny<'_>> = numbers.iter().map(Any::view).collect();
    measure("copy_views", 12, n, || bb(&views).clone());
    measure("view_numbers", 6, n, || {
        let sum: f64 = bb(&views).iter().map(|a| f64::from(a.to_number())).sum();
        assert_eq!(sum, (n * (n - 1) / 2) as f64);
    });
    let pool = [
        Any::from(42.),
        Any::from(false),
        Any::undefined(),
        String::from_utf8("sample").to_any(),
        [Any::from(0.)].to_array().to_any(),
        BigInt::from(42u64).to_any(),
    ];
    let slots = Values::from(&pool);
    measure("slot_read", 2_000_000, pool.len(), || {
        let count = bb(slots).iter().filter(|v| v.to_boolean()).count();
        assert_eq!(count, 4);
    });
    let mixed: Vec<_> = (0..n).map(|i| pool[i % pool.len()].clone()).collect();
    measure("mixed_bool", 6, n, || {
        bb(&mixed).iter().filter(|v| v.view().to_boolean()).count()
    });
    measure("clone_mixed", 8, n, || bb(&mixed).clone());
    let arrays: Vec<Array> = (0..65536)
        .map(|i| (0..i % 8).map(|_| Any::undefined()).to_array())
        .collect();
    let strings: Vec<_> = (0..65536)
        .map(|i| String::from_utf8(&"abcdefg"[..i % 8]))
        .collect();
    measure("array_length", 256, arrays.len(), || {
        bb(&arrays).iter().map(|a| a.length() as u64).sum::<u64>()
    });
    measure("string_length", 256, strings.len(), || {
        bb(&strings).iter().map(|a| a.length() as u64).sum::<u64>()
    });
    let group = Function::function_group(
        [Any::from(1.), Any::from(2.)],
        [
            GroupEntry {
                code: |this, _| this.frame().item(0).to_any(),
                length: 0,
                text: None,
            },
            GroupEntry {
                code: |this, _| this.frame().item(1).to_any(),
                length: 0,
                text: None,
            },
        ],
    );
    let sibling = group.group_member(1);
    assert_eq!(sibling.call_slice(&[]), Any::from(2.));
    measure("call_captured", 2000000, 1, || bb(&sibling).call_slice(&[]));
    measure("select_sibling", 2000000, 1, || {
        bb(&group).group_member(bb(1))
    });
    measure("select_call", 2000000, 1, || {
        bb(&group).group_member(bb(1)).call_slice(&[])
    });
}
