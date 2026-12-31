use nanvm_lib::vm::{Any, Index, ToAny, ToArray};
use std::{hint::black_box, time::Instant};

fn main() {
    const N: u32 = 1024;
    let array = (0..N).map(|i| Any::from(f64::from(i))).to_array().to_any();
    let view = black_box(array.view());
    for i in [0, N - 1, N, u32::MAX] {
        let expected = if i < N {
            Any::from(f64::from(i))
        } else {
            Any::undefined()
        };
        for key in [Index::Element(i), Index::Number(f64::from(i).into())] {
            assert!(view.dot(key).to_any().same_value(&expected));
        }
    }
    let empty = [].to_array().to_any();
    assert!(
        empty
            .view()
            .dot(Index::Element(0))
            .to_any()
            .same_value(&Any::undefined())
    );
    for case in ["hit", "miss", "mixed"] {
        let mut seed = 42u32;
        let keys: Vec<_> = (0..16384)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let i = seed >> 21;
                match case {
                    "hit" => i % N,
                    "miss" => i | N,
                    _ => i,
                }
            })
            .collect();
        let run = || {
            for &i in &keys {
                black_box(view.dot(Index::Element(i)));
            }
        };
        run();
        let start = Instant::now();
        for _ in 0..256 {
            run();
        }
        println!(
            "{case},{:.5}",
            start.elapsed().as_secs_f64() * 1e9 / (keys.len() * 256) as f64
        );
    }
}
