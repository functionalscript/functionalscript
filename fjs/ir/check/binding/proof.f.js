/**
 * The proofs of the binding rules are the checker's own, which reach this
 * module through `check`: an interface of instructions, the functions of
 * `Ref`, and the constants and literals that one ABI imports
 * ([proof.f.js](../proof.f.js)). The rules with a reference of another
 * runtime are proved here.
 *
 * @import { Reference } from './types.ts'
 */

import { assertEq } from '../../../asserts/module.f.js'
import { countsBits, signature, u, unit } from '../../module.f.js'
import { empty } from '../../../types/ordered_map/module.f.js'
import { proof as checker } from '../proof.f.js'
import { shared, unbound } from './module.f.js'

/** A reference of a runtime that is not FunctionalScript's: a memory of one function and a `Cells` whose `keep` counts. @type {Reference} */
const other = {
    memory: ['Bytes', { abi: 'test:bytes', instructions: true, types: [], functions: [['peek', signature([['a', u(32)]], u(8))]] }],
    ref: ['Cells', { abi: 'test:cells', types: [], functions: [['keep', countsBits('dup', signature([['b', u(64)]], u(64)))]] }],
    rename: [['Cells', 'keep', 'cell_keep']],
}

export const proof = {
    memory: checker.memory,
    refs: checker.refs,
    constants: checker.constants,
    literals: checker.literals,
    interfaces: checker.interfaces,
    // the rules hold a module to the reference that they are given, whatever it names
    reference: () => {
        const peek = signature([['a', u(32)]], u(8))
        assertEq(unbound(other, 'M', { abi: 'test:bytes', instructions: true, types: [], functions: [['peek', peek]] }), null)
        assertEq(unbound(other, 'M', { abi: 'fjs:l0', instructions: true, types: [], functions: [['peek', peek]] }), "M says instructions, so it is L0's Bytes, of test:bytes, not of fjs:l0")
        assertEq(unbound(other, 'M', { abi: 'test:bytes', instructions: true, types: [], functions: [['poke', peek]] }), "M says instructions, and poke is no function of L0's Bytes, which the target binds")
        const kept = signature([['b', u(64)]], u(64))
        /** @type {(name: string) => string | null} */
        const held = name => shared(other, empty, () => null, [['H', { abi: 'fjs:host', types: [], functions: [[name, kept]] }]])
        // the host's name of the reference's function counts as the reference says
        assertEq(held('cell_keep'), "the functions L0's Cells.keep, which counts dup, and H.cell_keep, which counts nothing, are both the import cell_keep of fjs:host, and its names count on bits alike")
        assertEq(held('other'), null)
        assertEq(shared(other, empty, () => null, [['H', { abi: 'test:cells', types: [], functions: [['keep', countsBits('dup', signature([['b', u(64)]], unit))]] }]]),
            "H.keep is the import keep of test:cells, which L0's Cells.keep declares as (b: u(64)) -> u(64), not (b: u(64)) -> unit")
    },
}
