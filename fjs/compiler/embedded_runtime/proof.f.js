import { runtime } from './module.f.js'
import { assert, assertEq, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { runPure } from '../../effects/module.f.js'
import { read } from '../../edag/host/property/module.f.js'

export const proof = /** @type {const} */ ({
    sharedRuntime: () => {
        const result = assertNotNullish(runPure(runtime)[0])
        assertEq(assertOk(result), assertOk(assertNotNullish(runPure(runtime)[0])))
        const dot = assertOk(read(result, 'dot'))
        assert(typeof dot === 'function' && dot()[0] === '=>')
    },
})
