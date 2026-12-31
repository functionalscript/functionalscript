/**
 * Proofs of [the binding tables](./module.f.js): a static's body, length
 * and variadic flag, a helper's length from the EDAG, the L1 bodies each
 * helper names, and which static a value is.
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { boundHelpers, boundStaticOf, boundStatics, helperBodies, helperLength, specialOf, staticOf, staticOp } from './module.f.js'

export const proof = {
    statics: () => {
        const keys = boundStatics.find(([id]) => id === 'Object.keys')
        assertStructurallySame(keys, ['Object.keys', 'objectKeys', 1n, false])
        const is = boundStatics.find(([id]) => id === 'Object.is')
        assertStructurallySame(is, ['Object.is', 'objectIs', 2n, false])
        const max = boundStatics.find(([id]) => id === 'Math.max')
        assertStructurallySame(max, ['Math.max', 'mathMax', 2n, true])
        const from = boundStatics.find(([id]) => id === 'String.fromCharCode')
        assertStructurallySame(from, ['String.fromCharCode', 'fromCharCode', 1n, true])
        assertEq(boundStatics.find(([id]) => id === 'entry'), undefined)
    },
    helpers: () => {
        assertEq(boundHelpers.includes('encodeURIComponent'), true)
        assertEq(boundHelpers.includes('entry'), true)
        assertEq(boundHelpers.includes('hasEntry'), true)
        assertEq(boundHelpers.includes('refMap'), true)
        assertEq(boundHelpers.includes('slice'), true)
        assertEq(boundHelpers.includes('charCodeAt'), true)
        assertEq(boundHelpers.includes('Object.keys'), true)
        assertEq(boundHelpers.includes('structEq'), true)
    },
    length: () => {
        assertEq(helperLength('entry'), 2n)
        assertEq(helperLength('hasEntry'), 2n)
        assertEq(helperLength('structEq'), 2n)
        assertEq(helperLength('refMap'), 2n)
        assertEq(helperLength('slice'), 3n)
        assertEq(helperLength('charCodeAt'), 2n)
        assertEq(helperLength('Object.keys'), 1n)
        assertEq(helperLength('Object.is'), 2n)
        assertEq(helperLength('Math.max'), 2n)
        assertEq(helperLength('missing'), 2n)
    },
    bodies: () => {
        assertStructurallySame(helperBodies('entry'), ['entry'])
        assertStructurallySame(helperBodies('hasEntry'), ['hasEntry'])
        assertStructurallySame(helperBodies('structEq'), ['structEq'])
        assertStructurallySame(helperBodies('refMap'), ['refMapRead', 'refMapWrite'])
        assertStructurallySame(helperBodies('slice'), ['sliceMethod'])
        assertStructurallySame(helperBodies('charCodeAt'), ['charCodeAt'])
        assertStructurallySame(helperBodies('Object.keys'), ['objectKeys'])
        assertStructurallySame(helperBodies('Math.max'), ['mathMax'])
        assertStructurallySame(helperBodies('String.fromCharCode'), ['fromCharCode'])
    },
    // a static that is an operator of the IR, one that L1 alone binds, and values that are neither
    values: () => {
        assertEq(staticOp('Math.abs'), 'abs')
        assertEq(staticOf(['Math.sqrt']), 'sqrt')
        assertEq(staticOf(['Math.floor']), null)
        assertEq(staticOf(1), null)
        assertEq(boundStaticOf(['Object.keys']), 'Object.keys')
        assertEq(boundStaticOf(['entry']), null)
        assertEq(boundStaticOf(1), null)
        assertStructurallySame(specialOf(['Math.sqrt']), ['op', 'sqrt'])
        assertStructurallySame(specialOf(['Object.keys']), ['static', 'Object.keys'])
        assertEq(specialOf(1), null)
    },
}
