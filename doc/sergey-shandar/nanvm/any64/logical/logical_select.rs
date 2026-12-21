use nanvm_lib::vm::{Any, String, ToAny, Values, unstable::strict_eq};
use std::{hint::black_box, time::Instant};

// The borrowed expression from #4859, ((a && b) || c) === b.
fn select(args: Values<'_>) -> Any {
    strict_eq(
        Any::view_argument(args, 0)
            .logical_and_view(|| Any::view_argument(args, 1))
            .logical_or_view(|| Any::view_argument(args, 2)),
        Any::view_argument(args, 1),
    )
}

fn main() {
    const N: usize = 1_000_000;
    for (case, a, b, expected) in [
        ("select_b", "left", "middle", true),
        ("falsy_a", "", "middle", false),
        ("falsy_b", "left", "", false),
    ] {
        let pool = [a, b, "fallback"].map(|s| String::from_utf8(s).to_any());
        let args = Values::from(&pool);
        assert!(select(args).same_value(&Any::from(expected)));
        let run = || {
            for _ in 0..N {
                black_box(select(black_box(args)));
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
}
