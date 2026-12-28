/**
 * Proofs of the representation of a long string ([rep.f.js](./rep.f.js)):
 * each builder's term, spelled out once more here, the one other place
 * that names the block's type, the 4 bytes of its length and the 2 bytes
 * of a unit.
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { string } from '../../l0/module.f.js'
import { add, and, call, eq, get, if_, lt, n, or, seal, shl, true_, unseal } from '../../module.f.js'
import { IR_STRING, blockTerm, isIrStringTerm, isStaticStringTerm } from '../box/module.f.js'
import { rep } from './rep.f.js'
import { pack } from './short.f.js'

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
    // a string that came from elsewhere is read by its block: a unit by its place, with one copy of the memory
    // where it is of the heap, since every block of the heap lies as a new one, and by a host from its first unit
    elsewhere: () => {
        assertStructurallySame(rep.unitOf(p), call('Memory', 'load16', [or(p, n(4n))]))
        assertStructurallySame(rep.unitOf(p, k), call('Memory', 'load16', [and(add(or(p, n(4n)), shl(k, n(1n))), n(0xFFFF_FFFFn))]))
        assertStructurallySame(rep.copies(p), isIrStringTerm(p))
        assertStructurallySame(rep.staticCopies(p), true_)
        assertStructurallySame(rep.hostUnits(p, k), or(rep.block(p, k), n(4n)))
    },
    // which bits are a string's block is the box's to say
    kinds: () => {
        assertStructurallySame(rep.isBlock(p), isIrStringTerm(p))
        assertStructurallySame(rep.isStatic(p), isStaticStringTerm(p))
    },
    // a read takes a static string's block from its bits, and a block of the heap's from the Heap's check, of the
    // bits or of what the caller's own check of the box answered for them
    read: () => {
        assertStructurallySame(rep.block(p), if_(isStaticStringTerm(p), blockTerm(p), call('Heap', 'check', [p])))
        assertStructurallySame(rep.block(p, k), if_(isStaticStringTerm(p), blockTerm(p), call('Heap', 'check', [k])))
    },
    // the units of a new string are written at the address in its bits, which the function that writes them opens
    // as it opens any string that it defines: the builder is that term and no conversion of its own
    writable: () => {
        assertStructurallySame(rep.writable(p), blockTerm(unseal(p)))
    },
    // a candidate begins with a head where the first eight bytes of its block are the head under the mask. They are
    // the block's own in every string that the representation admits: the Heap gives a block in eights and never
    // none, and a static block is a literal's that no short box holds, and every string of two units or fewer has
    // a short box, so a static block has three units at least, ten bytes
    begins: () => {
        assertStructurallySame(rep.begins(p, k, k), eq(and(call('Memory', 'load64', [rep.block(p)]), k), k))
        assertEq([[], [0], [0xFFFF], [0, 0], [0xFFFF, 0xFFFF], [0xFFFF, 0], [0, 0xFFFF]].map(units => pack(units)[0]).join(), 'ok,ok,ok,ok,ok,ok,ok')
        assert(rep.header + 3n * rep.unit >= 8n)
    },
    // the head of a block is its first eight bytes, the length and two units, and of a block of fewer than two
    // units the length alone, whose other four bytes are none of its own
    head: () => {
        assertStructurallySame(rep.head(p, (mask, head) => and(mask, head)), if_(lt(call('Memory', 'load32', [p]), n(2n)),
            and(n(0xFFFF_FFFFn), call('Memory', 'load32', [p])),
            and(n(0xFFFF_FFFF_FFFF_FFFFn), call('Memory', 'load64', [p]))))
    },
}
