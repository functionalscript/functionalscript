/**
 * The self-compile check of the way to WebAssembly through the IR:
 * `fjs/ir/build`, run on Node, writes itself as a WebAssembly module, and
 * that module, run in the JavaScript host, writes the module of the same
 * sources again. The two are the same bytes.
 *
 * It checks what [`ir_self_compile`](../ir_self_compile/module.f.js) cannot:
 * the emitter of WebAssembly, the runtime in it, and the JavaScript host with
 * its limits, on the largest program there is. A host that copies too much of
 * a program's data passes every small proof and stops here.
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
const directory = /** @type {const} */ ('"$RUNNER_TEMP/ir-wasm"')

const first = /** @type {const} */ (`${directory}/first.wasm`)

const second = /** @type {const} */ (`${directory}/second.wasm`)

/** The command that makes the directory the two writes go to. */
export const prepare = /** @type {const} */ (`mkdir ${directory}`)

const build = /** @type {const} */ ('build ./fjs/ir/build/main.f.js')

const target = /** @type {const} */ ('--target wasm')

/** The module written by Node, and the module written by that module. */
export const writes = /** @type {const} */ ([
    `node ./fjs/ir/build/main.mjs ${build} ${first} ${target}`,
    `node ./fjs/ir/host/js/run.mjs ${first} ${build} ${second} ${target}`,
])

/** The check's terminal work: the two modules are the same bytes. */
export const compare = /** @type {const} */ (`git diff --no-index --exit-code --stat ${first} ${second}`)

/** @type {readonly MetaStep[]} */
export const irWasmSelfCompileSteps = [
    test({ run: prepare }),
    ...environmentSteps(writes),
    test({ run: compare }),
]

/** The job's id, and the id of the check it runs. */
export const irWasmSelfCompileJobId = /** @type {const} */ ('ir-wasm-self-compile')

/**
 * The check as a job of its own, on the canonical runner and within the limit
 * of every job. It needs nothing but Node.
 *
 * @type {Job}
 */
export const irWasmSelfCompileJob = ubuntuArm([nodeVersionStep(), ...irWasmSelfCompileSteps])
