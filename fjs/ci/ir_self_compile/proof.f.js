/**
 * The IR's self-compile check: a directory outside the checkout, the C
 * written by Node, the program made of it, the C written by that program, and
 * the two compared, in that order.
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { compare, irSelfCompileJob, irSelfCompileJobId, irSelfCompileSteps, prepare, writes } from './module.f.js'
import { images, jobTimeout } from '../config/module.f.js'

/** @type {readonly string[]} */
const steps = [prepare, ...writes.map(write => `env ${write}`), compare]

export const proof = /** @type {const} */ ({
    steps: () => {
        assertStructurallySame(
            irSelfCompileSteps.map(step => [step.type, step.type === 'rust' ? undefined : step.step.run]),
            steps.map(run => ['test', run]))
    },
    // the job: the pinned Node, then the check's steps and nothing else, on
    // the canonical runner, within the limit of every job
    job: () => {
        assertEq(irSelfCompileJobId, 'ir-self-compile')
        assertEq(irSelfCompileJob['runs-on'], images.ubuntu.arm)
        assertEq(irSelfCompileJob['timeout-minutes'], jobTimeout)
        const runs = irSelfCompileJob.steps.map(step => step.run ?? step.uses ?? '')
        assertStructurallySame(runs.slice(-6), steps)
        assert(runs.slice(0, -6).some(run => run.includes('node --version')))
    },
    // both writes are of the same input; the second is by the program made of
    // the first, and the comparison is of those two directories
    commands: () => {
        assertEq(prepare, 'mkdir "$RUNNER_TEMP/ir"')
        assertStructurallySame(writes, [
            'node ./fjs/ir/build/main.mjs build ./fjs/ir/build/main.f.js "$RUNNER_TEMP/ir"/first',
            'make -C "$RUNNER_TEMP/ir"/first -j4 LTO=',
            '"$RUNNER_TEMP/ir"/first/program build ./fjs/ir/build/main.f.js "$RUNNER_TEMP/ir"/second',
            'make -C "$RUNNER_TEMP/ir"/first clean',
        ])
        assertEq(compare, 'git diff --no-index --exit-code --stat "$RUNNER_TEMP/ir"/first "$RUNNER_TEMP/ir"/second')
    },
})
