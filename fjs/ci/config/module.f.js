/**
 * Centralized version pins and OS images used by the CI generator: runner
 * images, tool versions (Bun, Deno, Rust, Node, Wasmtime, Wasmer, TSGO).
 *
 * @module
 */

export const images = /** @type {const} */({
    ubuntu: {
        intel: 'ubuntu-26.04',
        arm: 'ubuntu-26.04-arm'
    },
    macos: {
        intel: 'macos-26-intel',
        arm: 'macos-26'
    },
    windows: {
        intel: 'windows-2025',
        arm: 'windows-11-arm',
    }
})

export const bun = '1.5.0'

export const deno = '2.9.10'

export const node = /** @type {const} */ ('26.15.1')

/**
 * The other Node releases the packed CLI is run on: the oldest one that
 * `engines.node` of `package.json` admits, then the latest of the line between
 * it and {@link node}.
 */
export const consumerNodes = /** @type {const} */ (['22.1.0', '24.24.0'])

export const typescript = /** @type {const} */({
    version: '7.1.2',
})

export const rust = '1.101.0'

/**
 * The toolchain of the Miri check, the one check that needs a nightly: Miri
 * ships with no stable release. It is a nightly of one date, so the check is
 * of the same interpreter until this pin moves, and a date whose nightly has
 * the `miri` component, which not every nightly does.
 */
export const miri = /** @type {const} */ ('nightly-2026-12-30')

export const jobTimeout = /** @type {const} */ (30)

/**
 * The limit of the platform job that also runs the WebAssembly checks,
 * `ubuntu-arm`. With the native ones it takes about twenty-five minutes on a
 * good runner, which leaves a slower one no room under {@link jobTimeout}.
 */
export const wasmPlatformTimeout = /** @type {const} */ (45)

/**
 * The limit of the job that compiles the compiler with itself. It is the
 * longest job: writing a module evaluates it, so
 * each of the two writes of the whole compiler takes tens of minutes.
 */
export const selfCompileTimeout = /** @type {const} */ (90)

export const wasmtime = '52.0.1'

export const wasmer = '7.6.0'

export const spidermonkey = /** @type {const} */ ({
    version: '153.9.0',
})

export const actions = /** @type {const} */({
    'jdx/mise-action': 'v5',
    'actions/checkout': 'v7.0.1',
    'actions/setup-node': 'v7.2.0',
    'actions/upload-artifact': 'v7.0.2',
    'actions/download-artifact': 'v8.0.2',
    'actions/cache': 'v6.1.0',
    'dtolnay/rust-toolchain': rust,
})
