/**
 * Compiled by `fjs compile` into `../gen.fixtures/operators.rs`, committed and
 * drift-checked by `npm run gen` (see `../../../fjs/ci/README.md`). Consumed by
 * `../src/lib.rs`. Pins every eager operator the grammar admits. Each
 * yields a value directly. The compiler binds the result of computing
 * `n` once and clones it at each use.
 */
const n = 2 * 3;
export default [
    n + 1, n - 1, n * 2, n / 4, n % 4, n ** 2, -n, ~n, !n, typeof n, [n] instanceof Array,
    n === 6, n !== 6, n < 7, n <= 6, n > 7, n >= 6,
    n & 3, n | 1, n ^ 1, n << 1, n >> 1, n >>> 1,
    "a" + "b", 1 + 2 * 3,
];
