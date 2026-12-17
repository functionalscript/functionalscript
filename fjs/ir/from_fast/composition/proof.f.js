/** Proof of the supported program provider selections. */

import { assert, assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { components, compose } from './module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/module.f.js'
import { checkedPaged, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

/** @type {(...args: Parameters<typeof components>) => import('./types.ts').Providers} */
const providers = options => assertOk(compose(components(options)))

export const proof = {
    compatibility: () => {
        const selected = components({ debug: true })
        const arena = components({ paged: false }).heap
        const ordinary = components({}).heap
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
    // every program links Any's module that holds function values, its debug variant under `debug` or `checkedKind`
    // (S2 step 3: the strings-only Any of `containers: false` is gone)
    providers: () => {
        const plain = providers({})
        assert(plain.heap === paged)
        assert(plain.string === stringWithHeap)
        assert(plain.any === withFunctions)
        const counted = providers({ checkedKind: true, paged: false })
        assert(counted.heap === countedHeap)
        assert(counted.any === checkedWithFunctions)
        assert(providers({ paged: false }).heap === releaseHeap)
        const debug = providers({ debug: true })
        assert(debug.heap === checkedPaged)
        assert(debug.any === checkedWithFunctions)
    },
}
