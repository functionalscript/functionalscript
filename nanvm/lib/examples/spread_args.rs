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
static ALL: StaticFunction<A> = StaticFunction {
    code: |_, args| Ok(Any::rest(args, 0).to_any()),
    length: 0,
    text: None,
};
fn main() {
    use nanvm_lib::vm::unstable::{spread_array, spread_item};
    let large: Array<A> = (0..4096).map(|i| f64::from(i).to_any()).to_array();
    for (label, callee) in [("first", &FIRST), ("rest_all", &ALL)] {
        let f = black_box(Function::from_static(callee).to_any());
        let run = || {
            let args = spread_array([spread_item(large.clone().to_any()).unwrap()]).unwrap();
            black_box(Any::call(f.clone(), args).unwrap());
        };
        for _ in 0..100 {
            run();
        }
        let start = Instant::now();
        let count = COUNT.load(Relaxed);
        for _ in 0..1000 {
            run();
        }
        let elapsed = start.elapsed();
        println!(
            "{label} {:.2} us/call {:.2} alloc/call",
            elapsed.as_micros() as f64 / 1000.,
            (COUNT.load(Relaxed) - count) as f64 / 1000.
        );
    }
}
