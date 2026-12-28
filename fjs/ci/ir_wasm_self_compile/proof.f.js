/**
 * The IR's self-compile check through WebAssembly: a directory outside the
 * checkout, the module written by Node, the module written by that module,
 * and the two compared, in that order.
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { compare, irWasmSelfCompileJob, irWasmSelfCompileJobId, irWasmSelfCompileSteps, prepare, writes } from './module.f.js'
import { images, jobTimeout } from '../config/module.f.js'

/** @type {readonly string[]} */
const steps = [prepare, ...writes.map(write => `env ${write}`), compare]

export const proof = /** @type {const} */ ({
    steps: () => {
        assertStructurallySame(
            irWasmSelfCompileSteps.map(step => [step.type, step.type === 'rust' ? undefined : step.step.run]),
            steps.map(run => ['test', run]))
    },
    // the job: the pinned Node, then the check's steps and nothing else, on
    // the canonical runner, within the limit of every job
    job: () => {
        assertEq(irWasmSelfCompileJobId, 'ir-wasm-self-compile')
        assertEq(irWasmSelfCompileJob['runs-on'], images.ubuntu.arm)
        assertEq(irWasmSelfCompileJob['timeout-minutes'], jobTimeout)
        const runs = irWasmSelfCompileJob.steps.map(step => step.run ?? step.uses ?? '')
        assertStructurallySame(runs.slice(-4), steps)
        assert(runs.slice(0, -4).some(run => run.includes('node --version')))
    },
    // both writes are of the same input; the second is by the module that the
    // first made, and the comparison is of those two files
    commands: () => {
        assertEq(prepare, 'mkdir "$RUNNER_TEMP/ir-wasm"')
        assertStructurallySame(writes, [
            'node ./fjs/ir/build/main.mjs build ./fjs/ir/build/main.f.js "$RUNNER_TEMP/ir-wasm"/first.wasm --target wasm',
            'node ./fjs/ir/host/js/run.mjs "$RUNNER_TEMP/ir-wasm"/first.wasm build ./fjs/ir/build/main.f.js "$RUNNER_TEMP/ir-wasm"/second.wasm --target wasm',
        ])
        assertEq(compare, 'git diff --no-index --exit-code --stat "$RUNNER_TEMP/ir-wasm"/first.wasm "$RUNNER_TEMP/ir-wasm"/second.wasm')
    },
})
