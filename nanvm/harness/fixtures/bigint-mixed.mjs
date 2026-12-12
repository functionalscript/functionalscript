/**
 * Compiled by `fjs compile` into `../gen.fixtures/bigint_mixed.rs`, committed and
 * drift-checked by `npm run gen` (see `../../../fjs/ci/README.md`). Consumed by
 * `../src/lib.rs`. Mixing a bigint and a number in arithmetic throws a
 * `TypeError`. As with division by zero in `throws.mjs`, the VM unwinds.
 * The operands are operations, so no literal pair is folded.
 */
const n = 2n * 3n;
const m = 2 * 3;
// @ts-expect-error — the point is the mix TypeScript refuses.
export default n + m;
