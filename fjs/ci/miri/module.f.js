/**
 * The Miri check: the tests of `nanvm-lib`, the crate that holds NaNVM's
 * handwritten `unsafe`, run by Miri, the interpreter that reports undefined
 * behaviour a native run passes over in silence: a read past an allocation,
 * a use after a free, a reference that outlives what it borrows, a leak.
 *
 * Miri ships with the nightly toolchain alone, so the job installs the
 * nightly that `../config/module.f.js` pins, beside the stable toolchain of
 * every other Rust check, and names it in the command. Nothing else of the
 * repository builds with it.
 *
 * The commands are exported so that the successful-check cache names the
 * check by them, and not by a copy of their text.
 *
 * @module
 *
 * @import { Job, MetaStep } from '../common/types.ts'
 */

import { test, ubuntuArm } from '../common/module.f.js'
import { miri } from '../config/module.f.js'
import { environmentCommand, environmentSteps } from '../environment/module.f.js'
import { nodeVersionStep } from '../node/module.f.js'

/**
 * The pinned nightly with Miri, and the standard library's source, which
 * Miri builds for itself. `rustup` is the one mise installed Rust with.
 */
export const install = /** @type {const} */ (`rustup toolchain install ${miri} --profile minimal --component miri --component rust-src`)

/** The check's terminal work: the crate's tests, interpreted. */
export const check = /** @type {const} */ (`cargo +${miri} miri test -p nanvm-lib`)

/**
 * Miri adds a rounding error of its own to the operations whose precision
 * Rust leaves to the platform, `powf` among them, and the VM's proofs of
 * number arithmetic expect what the host's answers. Without that error Miri
 * answers as the host does
 * ([Miri coverage](../../../nanvm/lib/todo/miri-coverage.md)).
 */
export const flags = /** @type {const} */ ('-Zmiri-no-extra-rounding-error')

/** @type {readonly MetaStep[]} */
export const miriSteps = [
    ...environmentSteps([install]),
    test({ run: environmentCommand(check), env: { MIRIFLAGS: flags } }),
]

/** The job's id. */
export const miriJobId = /** @type {const} */ ('miri')

/**
 * The check as a job of its own, on the canonical runner and within the limit
 * of every job: an interpreted run is the slowest Rust check, and no platform
 * job waits for it. Node is there for the successful-check cache alone.
 *
 * @type {Job}
 */
export const miriJob = ubuntuArm([nodeVersionStep(), ...miriSteps])
