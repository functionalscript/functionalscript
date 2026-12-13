/**
 * Proofs of String's IR module where the IR heap holds long strings
 * ([heap.f.js](./heap.f.js)): what it imports, defines and exports, that
 * both stages type every function, which of them may fail, and that its
 * hooks are Any's that know the IR heap. [heap.proof.mjs](./heap.proof.mjs)
 * runs it on the host's engine against [the model](./model/module.f.js).
 */

import { assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { codeUnit, definedBy } from '../../module.f.js'
import { withHeap as anyWithHeap } from '../any/module.f.js'
import { most, withHeap } from './heap.f.js'

export const proof = {
    // It imports NaNVM's references, the Heap, the memory, L0's String and its maker, defines Any, and exports
    // String's four functions.
    surface: () => {
        assertEq(withHeap.imports.map(([k]) => k).join(), 'Ref,Heap,Memory,String')
        assertEq(definedBy(withHeap), 'Any')
        assertEq(withHeap.exports.join(), 'length,unit,concat,substring,from_unit')
        // Shared most is V8's max JS string length, so every IR string can cross on both hosts.
        assertEq(most, 0x1FFF_FFE8n)
        // Any's definition and hooks are those of Any that know the IR heap, so a long string counts through the Heap.
        assertStructurallySame(withHeap.defines, anyWithHeap.defines)
        const hooks = ['isRef', 'dup', 'drop', 'kind']
        assertStructurallySame(withHeap.functions.filter(([k]) => hooks.includes(k)), anyWithHeap.functions.filter(([k]) => hooks.includes(k)))
    },
    // Both stages type every function. `length` and `concat` do not fail, since a forged box and a sum past what a
    // block holds are misuses; `unit` and `substring` fail outside the string, as L0's do.
    effects: () => {
        const plain = assertOk(checkPlain(withHeap)).functions.map(([k]) => k)
        const owned = assertOk(check(assertOk(lifetime(withHeap))))
        assertEq(owned.functions.map(([k]) => k).join(), plain.join())
        const fails = owned.functions.filter(([k]) => withHeap.exports.includes(k)).map(([k, { fails }]) => `${k}: ${fails}`)
        assertEq(fails.join(', '), 'from_unit: false, length: false, unit: true, concat: false, substring: true')
    },
    // A3/A4: marked CodeUnit extractors; pack helpers retired; concat/substring unmarked.
    extractors: () => {
        const plain = assertOk(checkPlain(withHeap))
        const marked = plain.functions.filter(([, f]) => f.extractsCodeUnits === true).map(([k]) => k)
        assertEq(marked.join(),
            'unit_s2x16,unit_s3x16,unit_s4x7,unit_s5x7,unit_s6x7,unit_s7x7,unit_s8x6,short_unit,first_unit,unit_at,unit_of,unit')
        assertStructurallySame(assertNotNullish(plain.functions.find(([k]) => k === 'unit'))[1].result, codeUnit)
        assertStructurallySame(assertNotNullish(plain.functions.find(([k]) => k === 'first_unit'))[1].result, codeUnit)
        assertStructurallySame(assertNotNullish(plain.functions.find(([k]) => k === 'unit_at'))[1].result, codeUnit)
        assertEq(assertNotNullish(plain.functions.find(([k]) => k === 'concat'))[1].extractsCodeUnits, undefined)
        assertEq(assertNotNullish(plain.functions.find(([k]) => k === 'substring'))[1].extractsCodeUnits, undefined)
        assertEq(assertNotNullish(plain.functions.find(([k]) => k === 'concat'))[1].fails, false)
        assertEq(plain.functions.some(([k]) => k === 'pack_s1' || k === 'pack_s2'), false)
    },
}
