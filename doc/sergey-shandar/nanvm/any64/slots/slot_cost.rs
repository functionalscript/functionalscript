use nanvm_lib::vm::{Any, BigInt, Ref, String, ToAny, ToArray, VAny, Values};
use std::{hint::black_box as bb, time::Instant};

fn measure<T>(case: &str, mut f: impl FnMut() -> T) {
    const RUNS: usize = 2_000_000;
    bb(f());
    let start = Instant::now();
    for _ in 0..RUNS {
        bb(f());
    }
    println!(
        "{},{},{:.5}",
        size_of::<VAny>() * 8,
        case,
        start.elapsed().as_secs_f64() * 1e9 / (RUNS * 6) as f64
    );
}

fn truth(case: &str, pool: &[Any; 6], expected: usize) {
    let slots = Values::from(pool);
    measure(case, || {
        let count = bb(slots).iter().filter(|v| v.to_boolean()).count();
        assert_eq!(count, expected);
    });
}

fn main() {
    let pool = [
        Any::from(42.),
        Any::from(false),
        Any::undefined(),
        String::from_utf8("sample").to_any(),
        [Any::from(0.)].to_array().to_any(),
        BigInt::from(42u64).to_any(),
    ];
    let slots = Values::from(&pool);
    measure("visit", || {
        for v in bb(slots).iter() {
            bb(v);
        }
    });
    measure("classify", || {
        let n = bb(slots)
            .iter()
            .filter(|v| {
                matches!(
                    v.unpack_ref(),
                    Ref::Number(_) | Ref::String(_) | Ref::Array(_) | Ref::BigInt(_)
                )
            })
            .count();
        assert_eq!(n, 4);
    });
    truth("mixed", &pool, 4);
    let scalar = [
        Any::from(42.),
        Any::from(false),
        Any::undefined(),
        Any::from(1.),
        Any::from(true),
        Any::from(-1.),
    ];
    truth("scalar", &scalar, 4);
    for (case, index, expected) in [
        ("number", 0, 6),
        ("boolean", 1, 0),
        ("undefined", 2, 0),
        ("string", 3, 6),
        ("array", 4, 6),
        ("bigint", 5, 6),
    ] {
        let repeated = std::array::from_fn(|_| pool[index].clone());
        truth(case, &repeated, expected);
    }
}
