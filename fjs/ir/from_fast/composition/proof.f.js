/** Proof of the supported program provider selections. */

import { assert } from '../../../asserts/module.f.js'
import { providers } from './module.f.js'
import { checkedWithHeap, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { checkedWithArrays, withArrays } from '../../runtime/containers/module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/module.f.js'
import { checkedPaged, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

export const proof = {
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
