/**
 * Proofs of the narrow and wide representation of a long string
 * ([module.f.js](./module.f.js)): the terms of its builders that differ
 * from the stock record's, that both stages type String's module and the
 * components that are built from the record, and which functions differ
 * from the stock ones. [proof.mjs](./proof.mjs) runs them on the host's
 * engine.
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { check, checkPlain } from '../../../check/module.f.js'
import { lifetime } from '../../../lifetime/module.f.js'
import { add, and, call, equal, false_, get, if_, let_, n, ne, or, true_ } from '../../../module.f.js'
import { hostUnitAt } from '../../any/module.f.js'
import { blockTerm } from '../../box/module.f.js'
import { modulesOf as arraysOf } from '../../containers/module.f.js'
import { modulesOf as functionsOf } from '../../functions/module.f.js'
import { withHeap as stockStrings } from '../heap.f.js'
import { rep as stock } from '../rep.f.js'
import { parts, rep, staticBlock, withHeap } from './module.f.js'

const p = get('p')
const k = get('k')

/** The word of the block at `p`. */
const word = call('Memory', 'load32', [p])

export const proof = {
    // the count is the word's low 31 bits, a new block's word says wide, and a static block is narrow: its count
    // in 4 bytes of a header of 8, and a byte for each unit
    word: () => {
        assertStructurallySame(rep.length(p), and(word, n(0x7FFF_FFFFn)))
        assertStructurallySame(rep.setLength(p, k), call('Memory', 'store32', [p, or(k, n(0x8000_0000n))]))
        assertEq(staticBlock.header, 8n)
        assertEq(staticBlock.length, 4n)
        assertEq(staticBlock.unit, 1n)
        // the count that a block may hold leaves the bit free
        assert(stock.most < 0x8000_0000n)
        assertEq(rep.most, stock.most)
    },
    // a unit is read by the block's form: two bytes after 4 of a wide one, one byte after 8 of a narrow one
    read: () => {
        const wide = ne(and(word, n(0x8000_0000n)), n(0n))
        assertStructurallySame(rep.unitOf(p), if_(wide,
            call('Memory', 'load16', [or(p, n(4n))]),
            call('Memory', 'load8', [and(add(p, n(8n)), n(0xFFFF_FFFFn))])))
        assertStructurallySame(rep.copies(p), if_(stock.isBlock(p), ne(and(call('Memory', 'load32', [call('Heap', 'check', [p])]), n(0x8000_0000n)), n(0n)), false_))
        // a static block may be of either form, and a copy of its memory writes the units of a new block of the same one
        const isWide = ne(and(call('Memory', 'load32', [blockTerm(p)]), n(0x8000_0000n)), n(0n))
        assertStructurallySame(rep.staticCopies(p), isWide)
        assertStructurallySame(assertNotNullish(rep.thin).staticCopies(p), if_(isWide, false_, true_))
        // the head of a block is its count alone, under the count's bits
        assertStructurallySame(rep.head(p, (mask, head) => or(mask, head)), or(n(0x7FFF_FFFFn), rep.length(p)))
        // what makes and addresses a new block is the stock's
        assertStructurallySame(rep.fresh(k), stock.fresh(k))
        assertStructurallySame(rep.first(p), stock.first(p))
        assertStructurallySame(rep.unitAt(p, k), stock.unitAt(p, k))
    },
    // both stages type String's module of the record, and it differs from the stock one in the functions that
    // read a block's word or a unit, in `concat` and `substring`, and in its four functions more
    strings: () => {
        assertOk(checkPlain(withHeap))
        assertOk(check(assertOk(lifetime(withHeap))))
        assertEq(withHeap.exports.join(), stockStrings.exports.join())
        assertEq(assertNotNullish(parts.functions).map(([name]) => name).join(), 'fits,fill,short_bytes,put_all')
        const differing = withHeap.functions.filter(([name, f]) => {
            const g = stockStrings.functions.find(([j]) => j === name)
            return g === undefined || !equal(f.body, g[1].body)
        }).map(([name]) => name)
        assertEq(differing.join(), 'block_length,first_unit,unit_at,unit,concat,substring,fits,fill,short_bytes,put_all')
    },
    // The hosts read the units of either form where they lie, and tell the width by the address: a block is at a
    // multiple of 8, and so are a narrow one's units, after 8 bytes, but not a wide one's, after 4.
    hostUnits: () => {
        const b = get('b')
        assertStructurallySame(rep.hostUnits(b, b), let_('hp', stock.block(b, b), q =>
            and(add(q, if_(ne(and(call('Memory', 'load32', [q]), n(0x8000_0000n)), n(0n)), n(4n), n(8n))), n(0xFFFF_FFFFn))))
        assertEq(hostUnitAt(Number(staticBlock.header)), 1)
        assertEq(hostUnitAt(Number(staticBlock.wide.header)), 2)
    },
    // and both stages type the components that are built from the record, with no change to a component
    components: () => {
        for (const modules of [arraysOf(rep), functionsOf(rep)]) {
            for (const m of [modules.plain, modules.checked]) {
                assertOk(checkPlain(m))
                assertOk(check(assertOk(lifetime(m))))
            }
        }
    },
}
