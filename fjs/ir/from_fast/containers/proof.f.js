/**
 * Proofs of [the object and array literals](./module.f.js): its helpers take
 * a lowering, so they run in the proofs of the
 * [lowering](../proof.f.js) and its programs, in
 * [`program.proof.f.js`](../program.proof.f.js),
 * [`lowered.proof.f.js`](../lowered.proof.f.js) and
 * [`containers.proof.f.js`](../containers.proof.f.js), which run here too,
 * so that this folder's coverage counts them. Here are its own of a literal
 * longer than a row; [`rows.proof.mjs`](./rows.proof.mjs) runs such.
 *
 * @import { Term } from '../../types.ts'
 * @import { _Scope } from '../types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { generate } from '../../../types/array/module.f.js'
import { error } from '../../../types/result/module.f.js'
import { array, l0 } from '../../l0/module.f.js'
import { call, get } from '../../module.f.js'
import { okTyped, withoutType } from '../scope/module.f.js'
import { lower } from '../module.f.js'
import { programRuntime } from '../stand_in.f.js'
import { sourceOf } from '../testlib.f.js'
import { inRow, inRows } from './module.f.js'

import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as containers } from '../containers.proof.f.js'

/** A scope that asks the checker for no type that it is given. @type {_Scope} */
const trusted = {
    ir: { name: 'f', locals: [], functions: [], imports: l0 },
    bindings: [],
    outer: () => null,
    imported: () => null,
    depth: 0,
    loops: [],
    inlining: [],
    building: [],
    module: () => error('no module'),
    closureOf: () => null,
    trusted: true,
}

/** How deep the `let`s and calls of a term go, in the values of the `let`s too. @type {(t: Term) => number} */
const depthOf = t => t[0] === 'let' ? 1 + Math.max(depthOf(t[2]), depthOf(t[3]))
    : t[0] === 'call' ? t[3].reduce((d, x) => Math.max(d, 1 + depthOf(x)), 0)
    : 0

/** The rows that `count` places make, each a call of its places on the builder, sealed. @type {(count: number) => Term} */
const rowsOf = count => assertOk(withoutType(inRows(trusted, [array, array], get('begun'), b => call('self', 'seal', [b]), count,
    (_s, b, lo, hi, last) => okTyped(last(call('self', `${lo}-${hi}`, [b])), array))))

/** A module lowered as a program. @type {(text: string) => ReturnType<ReturnType<typeof lower>>} */
const loweredText = text => {
    const { fast, imports } = assertOk(sourceOf(text))
    return lower({}, programRuntime)(fast, imports)
}

export const proof = {
    // As many places as a row holds are one term; more are a `let` for each row but the last, which seals; and more
    // than a row of rows are rows of rows, so the depth grows with a level and not with the count.
    rows: () => {
        const begun = get('begun')
        assertStructurallySame(rowsOf(inRow), call('self', 'seal', [call('self', '0-128', [begun])]))
        assertStructurallySame(rowsOf(inRow * 2 + 1),
            ['let', '#0', call('self', '0-128', [begun]),
                ['let', '#1', call('self', '128-256', [get('#0')]),
                    call('self', 'seal', [call('self', '256-257', [get('#1')])])]])
        assertEq(depthOf(rowsOf(inRow * inRow)), inRow + 1)
        assert(depthOf(rowsOf(inRow * inRow * 2)) <= inRow + 2)
    },
    // What a row refuses, the literal refuses, and no row after it is asked.
    refusedRow: () => assertEq(assertError(withoutType(inRows(trusted, [array, array], get('begun'), b => b, inRow * 3,
        (_s, b, lo) => lo === 0 ? okTyped(b, array) : error(`row ${lo}`)))), 'row 128'),
    // A long literal lowers in the stack that any other takes, and an item is named by its place in the literal.
    long: () => {
        const items = generate(2000, k => `${k}`)
        assertOk(loweredText(`export const f = x => [${items.join()}]`))
        assertOk(loweredText(`export const f = x => ({ ${items.map(k => `k${k}: x`).join()} })`))
    },
    lowering,
    programs,
    lowered,
    containers,
}
