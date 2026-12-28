/**
 * The self-compile check of the way to C through the IR: `fjs/ir/build`, run
 * on Node, writes itself as C, the C compiler of the runner makes a native
 * program of that, and the program writes the C of the same sources again.
 * The two directories are the same bytes.
 *
 * It is every pass from FunctionalScript to C, and the C runtime, checked on
 * the largest program there is: what a pass gets wrong makes a compiler that
 * stops or writes something else than Node does.
 *
 * The program is built without the options that make it fast (no link-time
 * optimization, no profile): they take longer than they save in one run, and
 * the check is of what the program writes.
 *
 * The commands are exported so that the successful-check cache names the
 * check by them, and not by a copy of their text.
 *
 * @module
 *
 * @import { Job, MetaStep } from '../common/types.ts'
 */

import { test, ubuntuArm } from '../common/module.f.js'
import { environmentSteps } from '../environment/module.f.js'
import { nodeVersionStep } from '../node/module.f.js'

/** Outside the checkout, which is what both writes read. */
const directory = /** @type {const} */ ('"$RUNNER_TEMP/ir"')

const first = /** @type {const} */ (`${directory}/first`)

const second = /** @type {const} */ (`${directory}/second`)

/** The command that makes the directory the two writes go to. */
export const prepare = /** @type {const} */ (`mkdir ${directory}`)

const build = /** @type {const} */ ('build ./fjs/ir/build/main.f.js')

/**
 * The C written by Node, the program made of it, and the C written by that
 * program. `make clean` then leaves in the first directory only what Node
 * wrote there.
 */
export const writes = /** @type {const} */ ([
    `node ./fjs/ir/build/main.mjs ${build} ${first}`,
    `make -C ${first} -j4 LTO=`,
    `${first}/program ${build} ${second}`,
    `make -C ${first} clean`,
])

/** The check's terminal work: the two directories hold the same files. */
export const compare = /** @type {const} */ (`git diff --no-index --exit-code --stat ${first} ${second}`)

/** @type {readonly MetaStep[]} */
export const irSelfCompileSteps = [
    test({ run: prepare }),
    ...environmentSteps(writes),
    test({ run: compare }),
]

/** The job's id, and the id of the check it runs. */
export const irSelfCompileJobId = /** @type {const} */ ('ir-self-compile')

/**
 * The check as a job of its own, on the canonical runner and within the limit
 * of every job. Its C compiler and `make` are the runner's, as they are for
 * the Rust checks.
 *
 * @type {Job}
 */
export const irSelfCompileJob = ubuntuArm([nodeVersionStep(), ...irSelfCompileSteps])
