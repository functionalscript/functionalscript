/**
 * Compiled by `fjs compile` into `../gen.fixtures/throws.rs`, committed and
 * drift-checked by `npm run gen` (see `../../../fjs/ci/README.md`). Consumed by
 * `../src/lib.rs`. Pins the failure contract end to end. Bigint division
 * by zero throws in JavaScript and unwinds the compiled module in Rust.
 */
export default 1n / 0n;
