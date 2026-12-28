/**
 * The Miri check: the pinned nightly installed with Miri, then the tests of
 * the crate run by it, without the rounding error Miri would add.
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { check, flags, install, miriJob, miriJobId, miriSteps } from './module.f.js'
import { images, jobTimeout, miri } from '../config/module.f.js'

export const proof = /** @type {const} */ ({
    steps: () => {
        assertStructurallySame(
            miriSteps.map(step => step.type === 'rust' ? undefined : [step.step.run, step.step.env]),
            [[`env ${install}`, undefined], [`env ${check}`, { MIRIFLAGS: flags }]])
    },
    // the job: the pinned Node, then the check's steps and nothing else, on
    // the canonical runner, within the limit of every job
    job: () => {
        assertEq(miriJobId, 'miri')
        assertEq(miriJob['runs-on'], images.ubuntu.arm)
        assertEq(miriJob['timeout-minutes'], jobTimeout)
        const runs = miriJob.steps.map(step => step.run ?? step.uses ?? '')
        assertStructurallySame(runs.slice(-2), [`env ${install}`, `env ${check}`])
        assert(runs.slice(0, -2).some(run => run.includes('node --version')))
        // no stable toolchain of the generator's own: mise has installed one
        assert(!runs.some(run => run.startsWith('dtolnay/rust-toolchain@')))
    },
    // the toolchain installed is the one the tests run with, and it is the pin
    commands: () => {
        assertEq(install, `rustup toolchain install ${miri} --profile minimal --component miri --component rust-src`)
        assertEq(check, `cargo +${miri} miri test -p nanvm-lib`)
        assertEq(flags, '-Zmiri-no-extra-rounding-error')
    },
})
