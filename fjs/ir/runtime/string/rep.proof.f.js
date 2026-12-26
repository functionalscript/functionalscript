/**
 * Proofs of the representation of a long string ([rep.f.js](./rep.f.js)):
 * each builder's term, spelled out once more here, the one other place
 * that names the block's type, the 4 bytes of its length and the 2 bytes
 * of a unit.
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { string } from '../../l0/module.f.js'
import { add, and, call, get, n, or, seal, shl } from '../../module.f.js'
import { IR_STRING, isIrStringTerm, isStaticStringTerm } from '../box/module.f.js'
import { rep } from './rep.f.js'

const p = get('p')
const k = get('k')

export const proof = {
    // a block holds V8's most units, 4 bytes of length and 2 bytes for a unit
    sizes: () => {
        assertEq(rep.most, 0x1FFF_FFE8n)
        assertEq(rep.header, 4n)
        assertEq(rep.unit, 2n)
        assertStructurallySame(rep.bytes(k), shl(k, n(1n)))
    },
    // a new string is sealed from the Heap's new block of type 0x40, of the units' bytes and the length's
    fresh: () => {
        assertStructurallySame(rep.fresh(k), seal(string, or(n(IR_STRING), call('Heap', 'alloc', [n(0x40n), add(shl(k, n(1n)), n(4n))]))))
    },
    // the length is the block's first word, and the units follow it
    block: () => {
        assertStructurallySame(rep.length(p), call('Memory', 'load32', [p]))
        assertStructurallySame(rep.setLength(p, k), call('Memory', 'store32', [p, k]))
        assertStructurallySame(rep.first(p), or(p, n(4n)))
        assertStructurallySame(rep.unitAt(p, k), and(add(p, add(n(4n), shl(k, n(1n)))), n(0xFFFF_FFFFn)))
        assertStructurallySame(rep.load(p), call('Memory', 'load16', [p]))
        assertStructurallySame(rep.store(p, k), call('Memory', 'store16', [p, k]))
    },
    // which bits are a string's block is the box's to say
    kinds: () => {
        assertStructurallySame(rep.isBlock(p), isIrStringTerm(p))
        assertStructurallySame(rep.isStatic(p), isStaticStringTerm(p))
    },
}
