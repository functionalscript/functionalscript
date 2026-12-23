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
 *   arms or more that do not trap so, one whose arm names its operand, and
 *   one whose operand calls a function, divides, or releases a value,
 *   which the pass does not take away. The trap there stays a trap.
 * - **Nothing else changes**: no type, no effect of a function, no name.
 *   An arm that ends in an assumed trap gives no value, so the type of the
 *   `match` is the type of the arm that stays.
 *
 * The pass is linear in the module: it writes each term once, and asks
 * whether a term only computes once per operand of a `match` that it
 * takes away.
 *
 * @module
 *
 * @import { Checked, OpName, Typed } from '../types.ts'
 */

/** The operators that only compute: none traps, and none gives a value up. @type {readonly OpName[]} */
const computing = ['add', 'sub', 'mul', 'neg', 'abs', 'eq', 'lt', 'le', 'and', 'or', 'xor', 'shl', 'shr', 'unseal', 'to_bits', 'from_bits', 'canon', 'float']

/** Whether a typed term ends in a trap marked `assumed`, after the `let`s before it. @type {(x: Typed) => boolean} */
const isAssumed = ([, t]) => t[0] === 'trap' ? t[2] === 'assumed' : t[0] === 'let' && isAssumed(t[3])

/** Whether a typed term only computes, so that a build that needs not its value may leave it out. @type {(x: Typed) => boolean} */
const computes = ([, t]) => {
    switch (t[0]) {
        case 'lit': case 'get': case 'constant': { return true }
        case 'op': { return computing.includes(t[1]) && t[2].every(computes) }
        case 'make': { return t[1].every(([, v]) => computes(v)) }
        case 'field': { return computes(t[1]) }
        case 'variant': { return computes(t[3]) }
        case 'match': { return computes(t[1]) && t[2].every(([, , body]) => computes(body)) }
        default: { return false }
    }
}

/** A typed term without the tests that lead only to assumed traps. @type {(x: Typed) => Typed} */
const term = x => {
    const [type, t] = x
    switch (t[0]) {
        case 'let': { return [type, ['let', t[1], term(t[2]), term(t[3])]] }
        case 'op': { return [type, ['op', t[1], t[2].map(term)]] }
        case 'call': { return [type, ['call', t[1], t[2], t[3].map(term)]] }
        case 'call_ref': { return [type, ['call_ref', term(t[1]), t[2].map(term)]] }
        case 'make': { return [type, ['make', t[1].map(([k, v]) => /** @type {const} */ ([k, term(v)]))]] }
        case 'field': { return [type, ['field', term(t[1]), t[2]]] }
        case 'variant': { return [type, ['variant', t[1], t[2], term(t[3])]] }
        case 'match': {
            // one arm of two or more, which names no operand, of an operand that only computes
            const kept = t[2].length === 1 ? [] : t[2].filter(([, , body]) => !isAssumed(body))
            if (kept.length === 1 && kept[0][1] === null && computes(t[1])) {
                return term(kept[0][2])
            }
            return [type, ['match', term(t[1]), t[2].map(([variants, binder, body, written]) => /** @type {const} */ ([variants, binder, term(body), written]))]]
        }
        case 'block': { return [type, ['block', t[1], t[2], term(t[3])]] }
        case 'loop': { return [type, ['loop', t[1], t[2].map(([k, p, first]) => /** @type {const} */ ([k, p, term(first)])), term(t[3])]] }
        case 'br': { return [type, ['br', t[1], term(t[2])]] }
        default: { return x }
    }
}

/**
 * The module for a release build: each constant and each function's body
 * without the tests that lead only to a trap marked `assumed`.
 *
 * @type {(m: Checked) => Checked}
 */
export const assume = m => ({
    ...m,
    constants: m.constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: term(c.value) }])),
    functions: m.functions.map(([k, f]) => /** @type {const} */ ([k, { ...f, body: term(f.body) }])),
})
