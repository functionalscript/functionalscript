/**
 * Compiled by `fjs compile` into `../gen.fixtures/throw.rs`, committed and
 * drift-checked by `npm run gen` (see `../../../fjs/ci/README.md`). Consumed by
 * `../src/lib.rs`. Pins the language's own `throw` end to end. The call
 * unwinds module initialization, and the harness catches the value passed
 * to the function.
 */
/** @type {(...a: readonly unknown[]) => never} */
const fail = (...a) => { throw a[0]; };
export default fail(7);
