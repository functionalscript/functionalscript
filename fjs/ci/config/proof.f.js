import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { actions, bun, consumerNodes, deno, images, jobTimeout, miri, node, rust, selfCompileTimeout, spidermonkey, typescript, wasmer, wasmPlatformTimeout, wasmtime } from './module.f.js'
import { dedup } from '../../types/array/module.f.js'

export const proof = /** @type {const} */ ({
    runnerImages: () => {
        const runners = Object.entries(images).flatMap(([system, architectures]) => {
            assertStructurallySame(Object.keys(architectures), ['intel', 'arm'])
            const names = Object.values(architectures)
            assert(names.every(name => name.startsWith(`${system}-`)))
            return names
        })
        assertEq(dedup(runners).length, runners.length)
    },
    versionPins: () => {
        for (const version of /** @type {const} */ ([bun, ...consumerNodes, deno, node, rust, spidermonkey.version, typescript.version, wasmer, wasmtime])) {
            const parts = version.split('.')
            assertEq(parts.length, 3)
            assert(parts.every(part => part.length !== 0 && Number.isSafeInteger(Number(part)) && Number(part) >= 0))
        }
        assertEq(actions['dtolnay/rust-toolchain'], rust)
        // a nightly of one date: `nightly-` and a date of ten characters
        assert(miri.startsWith('nightly-'))
        assertStructurallySame(miri.slice(8).split('-').map(part => part.length), [4, 2, 2])
        for (const [name, pin] of Object.entries(actions)) {
            assert(name.includes('/'))
            assert(pin.length !== 0)
        }
        assert(Number.isSafeInteger(jobTimeout) && jobTimeout > 0)
        // the platform job with the WebAssembly checks has more room than the others
        assert(Number.isSafeInteger(wasmPlatformTimeout) && wasmPlatformTimeout > jobTimeout)
        // the longest job, under GitHub's own limit of six hours
        assert(Number.isSafeInteger(selfCompileTimeout) && selfCompileTimeout > wasmPlatformTimeout && selfCompileTimeout < 360)
    },
})
