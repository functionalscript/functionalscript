/**
 * The inline hints of a module, held: a hint is `always`, `never` or
 * `units`, and a function hinted `always` does not reach itself through
 * such functions, is no kind of a type, and is not read as a value. The
 * rules read the module's terms and marks and no type
 * ([aspects.md](../../../../doc/sasha-gil/ir/aspects.md), G1).
 *
 * @module
 *
 * @import { Module, Term } from '../../types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { StringSet } from '../../../types/string_set/types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { contains, empty as noNames, fromValues, set } from '../../../types/string_set/module.f.js'
import { collect } from '../../module.f.js'

/** The names of the module's functions that a term reads as values. @type {(t: Term) => readonly string[]} */
const codes = collect(t => t[0] === 'code' ? [t[1]] : [])

/** The functions of the module that a term calls. @type {(t: Term) => readonly string[]} */
const callees = collect(t => t[0] === 'call' && t[1] === 'self' ? [t[2]] : [])

/**
 * Why a function's inline hint does not hold, or `null` where each does: a
 * hint is `always`, `never` or `units`, and a function hinted `always` reaches
 * itself through no chain of calls of such functions, since its copies
 * would never end, and is read as no value, since a value needs its code.
 * A type's `dup` and `drop` may be hinted too: the emitter copies them,
 * since the lifetime pass writes their calls after the inline pass has
 * run. Its `kind` may not, since the emitter writes a call of it in each
 * `match` of the type, which no pass sees.
 *
 * @type {(m: Module) => string | null}
 */
export const misinlined = m => {
    const strange = m.functions.find(([, { inline }]) => inline !== undefined && inline !== 'always' && inline !== 'never' && inline !== 'units')
    if (strange !== undefined) { return `${strange[0]}: an inline hint is always, never or units, not ${/** @type {unknown} */ (strange[1].inline)}` }
    const hinted = m.functions.flatMap(([k, f]) => f.inline === 'always' ? [/** @type {const} */ ([k, f])] : [])
    const always = fromEntries(hinted)
    const kinds = (m.defines?.types ?? []).map(([, { kind }]) => kind)
    /** The functions hinted `always` that a body calls. @type {(body: Term) => readonly string[]} */
    const next = body => callees(body).filter(g => at(g)(always) !== null)
    /** Whether `f` reaches itself through calls of functions hinted `always`: each such function is walked once. @type {(f: string, body: Term) => boolean} */
    const cycles = (f, body) => {
        /** @type {Stack<readonly string[]>} */
        let todo = { top: next(body), rest: null }
        /** @type {StringSet} */
        let seen = noNames
        while (todo !== null) {
            /** @type {NonNullable<Stack<readonly string[]>>} */
            const { top, rest } = todo
            todo = rest
            for (const g of top) {
                if (!contains(g)(seen)) {
                    seen = set(g)(seen)
                    todo = { top: next(assertNotNullish(at(g)(always)).body), rest: todo }
                }
            }
        }
        return contains(f)(seen)
    }
    const values = fromValues([...m.functions.flatMap(([, f]) => codes(f.body)), ...(m.constants ?? []).flatMap(([, c]) => codes(c.value))])
    const value = hinted.find(([k]) => contains(k)(values))
    const cycle = hinted.find(([k, f]) => cycles(k, f.body))
    const kind = hinted.find(([k]) => kinds.includes(k))
    return kind !== undefined ? `${kind[0]} is inline always and the kind of a type that the module defines, which the emitter calls in each match of it`
        : value !== undefined ? `${value[0]} is inline always and read as a value, which needs its code`
        : cycle !== undefined ? `${cycle[0]} is inline always and calls itself through functions inline always, so its copies would never end`
        : null
}
