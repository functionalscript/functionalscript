/**
 * The self-compile check's steps: a directory outside the checkout, the
 * compiler written by the checkout and then by what that wrote, and the two
 * writes compared, in that order.
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { compare, prepare, selfCompileJob, selfCompileJobId, selfCompileSteps, writes } from './module.f.js'
import { images, jobTimeout, selfCompileTimeout } from '../config/module.f.js'

export const proof = /** @type {const} */ ({
    steps: () => {
        assertStructurallySame(selfCompileSteps.map(step => [step.type, step.type === 'rust' ? undefined : step.step.run]), [
            ['test', prepare],
            ['test', `env ${writes[0]}`],
            ['test', `env ${writes[1]}`],
            ['test', compare],
        ])
    },
    // the job: the pinned Node, the dependencies, then the check's steps
    // and nothing else, on the canonical runner, for longer than other jobs
    job: () => {
        assertEq(selfCompileJobId, 'self-compile')
        assertEq(selfCompileJob['runs-on'], images.ubuntu.arm)
        assertEq(selfCompileJob['timeout-minutes'], selfCompileTimeout)
        assert(selfCompileTimeout > jobTimeout)
        const runs = selfCompileJob.steps.map(step => step.run ?? step.uses ?? '')
        assertStructurallySame(runs.slice(-5), ['env npm ci', prepare, `env ${writes[0]}`, `env ${writes[1]}`, compare])
        assert(runs.slice(0, -5).some(run => run.includes('node --version')))
    },
    // the second write is by the first one, run as the compiler, and both
    // are of the same input; the comparison is of those two files
    commands: () => {
        assertEq(prepare, 'mkdir "$RUNNER_TEMP/self"')
        assertStructurallySame(writes, [
            'node ./fjs/stable.mjs c ./fjs/stable.f.js "$RUNNER_TEMP/self"/first.f.js',
            'node --input-type=module -e "import { run } from \'./fjs/effects/node/module.mjs\'; await run((await import(process.argv[1])).main)" "$RUNNER_TEMP/self"/first.f.js c ./fjs/stable.f.js "$RUNNER_TEMP/self"/second.f.js',
        ])
        assertEq(compare, 'git diff --no-index --exit-code --stat "$RUNNER_TEMP/self"/first.f.js "$RUNNER_TEMP/self"/second.f.js')
    },
})
