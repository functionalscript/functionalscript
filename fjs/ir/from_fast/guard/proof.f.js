/**
 * Proofs of [the guarded reads and calls](./module.f.js): its helpers take
 * a lowering, so they run in the proofs of the
 * [lowering](../proof.f.js) and its programs, in
 * [`program.proof.f.js`](../program.proof.f.js),
 * [`lowered.proof.f.js`](../lowered.proof.f.js) and
 * [`optguard.proof.f.js`](../optguard.proof.f.js), which run here too, so
 * that this folder's coverage counts them. The guard of what an array
 * pattern reads has its own.
 *
 * @import { Module } from '../../types.ts'
 */

import { assert, assertEq, assertError, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { any } from '../../l0/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { f64 } from '../../module.f.js'
import { print } from '../../print/module.f.js'
import { programRuntime } from '../stand_in.f.js'
import { proof as lowering } from '../proof.f.js'
import { only, over, proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as optguard } from '../optguard.proof.f.js'

/** The body of `f` of a program, as text. @type {(m: Module) => string} */
const ofF = m => print({ imports: [], functions: [['f', assertNotNullish(m.functions.find(([x]) => x === 'bracket.body.f'))[1]]], exports: [] })

/** `f` of a program, as the lowering writes it. @type {(signatures: Parameters<typeof over>[0], text: string) => string} */
const lowered1 = (signatures, text) => ofF(assertOk(over(signatures, `export const f = ${text}`, programRuntime)))

/** Whether `f` keeps the new array apart from what its pattern reads. @type {(text: string) => boolean} */
const apart = text => text.includes('.of =>')

/** What an array pattern reads: an array as it is, or a new one of what the value iterates. */
const source = /** @type {const} */ ({
    // the new array has a local of its own, which alone is dropped, and the pattern's value borrows
    apart: () => {
        const program = assertOk(over({}, 'export const f = ([a, b]) => a === b', programRuntime))
        assert(apart(ofF(program)))
        const owned = ofF(assertOk(lifetime(program)))
        assertEq(owned.includes('dup'), false)
    },
    // one read of it, which FAST does not bind, copies only what it reads
    read: () => {
        const program = assertOk(over({}, 'export const f = t => { const [a] = t; return a }', programRuntime))
        assert(apart(ofF(program)))
        assertEq(ofF(assertOk(lifetime(program))).includes('dup(unseal(p0))'), false)
    },
    // a value known to be an array, or known not to be one, and one that no local holds, needs no new local
    known: () => {
        assertEq(apart(lowered1({}, 't => { const p = [t, 1]; const [a] = p; return a }')), false)
        assertEq(apart(lowered1(only([['t', f64]], any), 't => { const [a] = t; return a }')), false)
        assertEq(apart(lowered1({}, '() => { const [a, b] = 5; return a === b }')), false)
        assertEq(apart(ofF(assertOk(over({}, 'const c = [1, 2]\nexport const f = t => { const [a, b] = c; return a === b || t }', programRuntime)))), false)
    },
    // what the new array would refuse is refused
    refused: () => assertEq(assertError(over(only([['t', any]], any), 'export const f = t => { const [a, b] = t; return a === b }')), 'f: a spread in an array literal is not in this slice'),
})

export const proof = {
    source,
    lowering,
    programs,
    lowered,
    optguard,
}
