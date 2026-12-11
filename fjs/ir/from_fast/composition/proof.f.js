/** Proof of the supported program provider selections. */

import { assert, assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { components, compose } from './module.f.js'
import { checkedWithHeap, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { checkedWithArrays, withArrays } from '../../runtime/containers/module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/module.f.js'
import { checkedPaged, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

/** @type {(...args: Parameters<typeof components>) => import('./types.ts').Providers} */
const providers = (options, arrays, functions) => assertOk(compose(components(options, arrays, functions)))

export const proof = {
    compatibility: () => {
        const selected = components({ debug: true }, true, true)
        const arena = components({ paged: false }, false, false).heap
        const ordinary = components({}, false, false).heap
        assertEq(assertError(compose({ ...selected, heap: arena })), 'checked Any requires Heap.type_of, which release arena does not provide as an exported function')
        assertEq(assertError(compose({ ...selected, heap: ordinary })), 'checked Any requires Heap.type_of, which paged heap does not provide as an exported function')
        const { heap } = selected
        /** @type {string} */
        const missing = 'checked Any requires Heap.type_of, which checked paged heap does not provide as an exported function'
        /** @type {string} */
        const incompatible = 'checked Any requires Heap.type_of, but checked paged heap exports it with an incompatible signature'
        /** @param {typeof heap.module} module */
        const why = module => assertError(compose({ ...selected, heap: { ...heap, module } }))
        assertEq(why({ ...heap.module, exports: heap.module.exports.filter(k => k !== 'type_of') }), missing)
        assertEq(why({ ...heap.module, functions: heap.module.functions.filter(([k]) => k !== 'type_of') }), missing)
        assertEq(why({ ...heap.module, functions: heap.module.functions.map(([k, f]) => [k, k === 'type_of' ? { ...f, params: [] } : f]) }), incompatible)
        assertEq(why({ ...heap.module, functions: heap.module.functions.map(([k, f]) => [k, k === 'type_of' ? { ...f, counts: 'dup' } : f]) }), incompatible)
    },
    providers: () => {
        const scalar = providers({}, false, false)
        assert(scalar.heap === paged)
        assert(scalar.string === stringWithHeap)
        assert(scalar.any === anyWithHeap)
        const counted = providers({ checkedKind: true, paged: false }, false, false)
        assert(counted.heap === countedHeap)
        assert(counted.any === checkedWithHeap)
        const arrays = providers({ paged: false }, true, false)
        assert(arrays.heap === releaseHeap)
        assert(arrays.any === withArrays)
        const debug = providers({ debug: true }, true, false)
        assert(debug.heap === checkedPaged)
        assert(debug.any === checkedWithArrays)
        assert(providers({}, true, true).any === withFunctions)
        assert(providers({ debug: true }, true, true).any === checkedWithFunctions)
    },
}
