use nanvm_lib::{
    naive::Naive,
    vm::{Any, Array, Function, StaticFunction, ToAny, ToArray},
};
use std::{
    alloc::{GlobalAlloc, Layout, System},
    hint::black_box,
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
    time::Instant,
};
struct Alloc;
static COUNT: AtomicUsize = AtomicUsize::new(0);
unsafe impl GlobalAlloc for Alloc {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        COUNT.fetch_add(1, Relaxed);
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static GLOBAL: Alloc = Alloc;
type A = Naive;
static FIRST: StaticFunction<A> = StaticFunction {
    code: |_, args| Ok(Any::argument(args, 0)),
    length: 1,
    text: None,
};
static REST: StaticFunction<A> = StaticFunction {
    code: |_, args| Ok(Any::rest(args, 2).to_any()),
    length: 2,
    text: None,
};
static FORWARD: StaticFunction<A> = StaticFunction {
    code: |_, args| Function::from_static(&FIRST).call_slice(args),
    length: 0,
    text: None,
};
fn main() {
    let large: Array<A> = (0..4096).map(|i| f64::from(i).to_any()).to_array();
    for (case, desc) in [
        ("fixed", &FIRST),
        ("forward", &FORWARD),
        ("rest", &REST),
        ("large", &FIRST),
    ] {
        let f = black_box(Function::from_static(desc).to_any());
        let run = || {
            if case == "large" {
                black_box(Any::call(f.clone(), large.clone().to_any()).unwrap());
            } else {
                black_box(
                    Any::call_slice(f.clone(), &[1.0.to_any(), 2.0.to_any(), 3.0.to_any()])
                        .unwrap(),
                );
            }
        };
        for _ in 0..10000 {
            run();
        }
        let start = Instant::now();
        let count = COUNT.load(Relaxed);
        for _ in 0..500000 {
            run();
        }
        let elapsed = start.elapsed();
        println!(
            "{case} {:.2} ns/call {:.2} alloc/call",
            elapsed.as_nanos() as f64 / 500000.,
            (COUNT.load(Relaxed) - count) as f64 / 500000.
        );
    }
}
