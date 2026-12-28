/**
 * The assume pass: a checked module without the tests that lead only to a
 * trap marked `assumed` ([`assumed`](../module.f.js)), for a build that
 * trusts the invariants of the data that its modules write. A program runs
 * it on what the [checker](../check/module.f.js) answers, before an
 * emitter; a checked build leaves it out and traps at each such point.
 *
 * - **A branch whose other arms are assumed away is its one arm.** A
 *   `match` where every arm but one ends in a trap marked `assumed`, and
 *   that arm names no operand, becomes the arm's body, at the `match`'s
 *   type, where its operand only computes: literals, locals, constants,
 *   products, fields, variants, operators that cannot trap, and branches of those.
 *   So `if_(le(len, cap), body, assumed('not a value'))` is `body`, and a
 *   chain of such tests that ends in an assumed trap loses its last test.
 * - **Every other `match` stays**, with its assumed arms: one with two
 *   arms or more that do not trap so, one whose arm names its operand, one
 *   that calls the kind of its operand's type to test it, and one whose
 *   operand calls a function, divides, releases a value or reads a guarded
 *   constant, which the pass does not take away. The trap there stays a trap.
 * - **Nothing else changes**: no type, no effect of a function, no name.
 *   An arm that ends in an assumed trap gives no value, so the type of the
 *   `match` is the type of the arm that stays.
 *
 * The pass is linear in the module: it writes each term once, and tells
 * with it whether what it wrote only computes.
 *
 * @module
 *
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Checked, OpName, Typed } from '../types.ts'
 */

import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { testsKind } from '../check/order/module.f.js'
import { done, settleSplit, splitMap } from '../split/module.f.js'

/** The operators that only compute: none traps, and none gives a value up. @type {readonly OpName[]} */
const computing = ['add', 'sub', 'mul', 'neg', 'abs', 'eq', 'lt', 'le', 'and', 'or', 'xor', 'shl', 'shr', 'unseal', 'to_bits', 'from_bits', 'canon', 'float']

/** Whether a typed term ends in a trap marked `assumed`, after the `let`s before it. @type {(x: Typed) => boolean} */
const isAssumed = ([, t]) => t[0] === 'trap' ? t[2] === 'assumed' : t[0] === 'let' && isAssumed(t[3])

/**
 * A typed term without the tests that lead only to assumed traps, in a
 * module whose constants in `guarded` trap where they are read before
 * `init` reaches them.
 *
 * @type {(guarded: OrderedMap<true>) => (x: Typed) => Typed}
 */
const without = guarded => {
    /** The term, and whether it only computes, so that a build that needs not its value may leave it out. @type {(x: Typed) => readonly [Typed, boolean]} */
    const f = x => {
        const [type, t] = x
        switch (t[0]) {
            case 'lit': case 'get': { return [x, true] }
            case 'constant': { return [x, t[1] !== 'self' || at(t[2])(guarded) === null] }
            case 'let': { return [[type, ['let', t[1], term(t[2]), term(t[3])]], false] }
            case 'op': {
                const args = t[2].map(f)
                return [[type, ['op', t[1], args.map(([a]) => a)]], computing.includes(t[1]) && args.every(([, c]) => c)]
            }
            case 'call': { return [[type, ['call', t[1], t[2], t[3].map(term)]], false] }
            case 'call_ref': { return [[type, ['call_ref', term(t[1]), t[2].map(term)]], false] }
            case 'make': {
                const fields = t[1].map(([k, v]) => /** @type {const} */ ([k, f(v)]))
                return [[type, ['make', fields.map(([k, [v]]) => /** @type {const} */ ([k, v]))]], fields.every(([, [, c]]) => c)]
            }
            case 'field': {
                const [v, c] = f(t[1])
                return [[type, ['field', v, t[2]]], c]
            }
            case 'variant': {
                const [v, c] = f(t[3])
                return [[type, ['variant', t[1], t[2], v]], c]
            }
            case 'match': {
                const [operand, c] = f(t[1])
                const pure = c && !testsKind(t)
                // one arm of two or more, which names no operand, of an operand that only computes
                const kept = t[2].length === 1 ? [] : t[2].filter(([, , body]) => !isAssumed(body))
                if (kept.length === 1 && kept[0][1] === null && pure) {
                    return f(kept[0][2])
                }
                const arms = t[2].map(([variants, binder, body, names]) => /** @type {const} */ ([variants, binder, f(body), names]))
                return [
                    [type, ['match', operand, arms.map(([variants, binder, [body], names]) => /** @type {const} */ ([variants, binder, body, names]))]],
                    pure && arms.every(([, , [, a]]) => a),
                ]
            }
            case 'block': { return [[type, ['block', t[1], t[2], term(t[3])]], false] }
            case 'loop': { return [[type, ['loop', t[1], t[2].map(([k, p, first]) => /** @type {const} */ ([k, p, term(first)])), term(t[3])]], false] }
            case 'br': { return [[type, ['br', t[1], term(t[2])]], false] }
            default: { return [x, false] }
        }
    }
    /** @type {(x: Typed) => Typed} */
    const term = x => {
        const [r] = f(x)
        return r
    }
    return term
}

/** {@link assume} in parts, a run of functions each. @type {(m: Checked) => Split<Checked>} */
export const assumeSplit = m => {
    const term = without(fromEntries(m.constants.flatMap(([k, { guarded }]) => guarded === true ? [/** @type {const} */ ([k, true])] : [])))
    const constants = m.constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: term(c.value) }]))
    return splitMap(([k, f]) => /** @type {const} */ ([k, { ...f, body: term(f.body) }]), m.functions, functions => done({ ...m, constants, functions }))
}

/**
 * The module for a release build: each constant and each function's body
 * without the tests that lead only to a trap marked `assumed`.
 *
 * @type {(m: Checked) => Checked}
 */
export const assume = m => settleSplit(assumeSplit(m))
