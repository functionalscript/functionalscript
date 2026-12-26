use nanvm_lib::vm::{Any, String, ToAny, Values, unstable::strict_eq};
use std::{hint::black_box, time::Instant};

fn measure<T>(case: &str, f: impl Fn() -> T) {
    const N: usize = 1_000_000;
    let run = || {
        for _ in 0..N {
            black_box(f());
        }
    };
    run();
    let start = Instant::now();
    run();
    println!(
        "{},{},{:.5}",
        size_of::<Any>() * 8,
        case,
        start.elapsed().as_secs_f64() * 1e9 / N as f64
    );
}

fn main() {
    let pool = ["left", "middle", "fallback"].map(|s| String::from_utf8(s).to_any());
    let args = Values::from(&pool);
    let select = || {
        let args = black_box(args);
        Any::view_argument(args, 0)
            .logical_and_view(|| Any::view_argument(args, 1))
            .logical_or_view(|| Any::view_argument(args, 2))
    };
    assert!(select().strict_eq(pool[1].view()));
    measure("select_only", select);
    let b = pool[1].view();
    let c = pool[2].view();
    let same = || strict_eq(black_box(b), black_box(b));
    let different = || strict_eq(black_box(c), black_box(b));
    assert!(same().same_value(&Any::from(true)));
    assert!(different().same_value(&Any::from(false)));
    measure("equal_string", same);
    measure("different_lengths", different);
}
