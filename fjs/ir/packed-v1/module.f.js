/**
 * V1 experiment. The constructor's existing IR signature checks each caller.
 * Constant fields also represent explicit padding. Array order is operand order.
 *
 * @module
 *
 * @import { Layout, P2, P3 } from './types.ts'
 * @import { Fn, Term, Param } from '../types.ts'
 */
import { and, asInt, equal, fn, get, n, or, shl, shr, u } from '../module.f.js'

/**
 * Build a scalar constructor only for a complete disjoint physical layout.
 * Each dynamic field gives its checked parameter name and type.
 *
 * @type {(bits: Layout[0], fields: Layout[1]) => Fn | null}
 */
export const constructorOf = (bits, fields) => {
    const word = u(bits)
    /** @type {(i: number, used: bigint, fixed: bigint, params: readonly Param[], terms: readonly Term[]) => Fn | null} */
    const build = (i, used, fixed, params, terms) => {
        if (i === fields.length) {
            return used === word[2] ? fn(params, word, terms.reduce((a, b) => or(a, b), n(fixed))) : null
        }
        const [place, width, value] = fields[Number(i)]
        if (place < 0n || width < 1n || place + width > BigInt(bits)) { return null }
        const limit = (1n << width) - 1n
        const mask = limit << place
        if ((used & mask) !== 0n) { return null }
        if (typeof value === 'bigint') {
            return value < 0n || value > limit ? null : build(i + 1, used | mask, fixed | (value << place), params, terms)
        }
        const [name, type] = value
        if (params.some(([key]) => key === name)) { return null }
        const range = asInt(type)
        if (range === null || range[1] < 0n || range[2] > limit) { return null }
        const leaf = get(name)
        const term = place === 0n ? leaf : shl(leaf, n(place))
        return build(i + 1, used | mask, fixed, [...params, value], [...terms, term])
    }
    return build(0, 0n, 0n, [], [])
}

/**
 * Project a named dynamic field as unsigned bits. The pack's caller checks
 * physical identity before erasure. Reading bits never introduces a brand.
 * @type {(layout: Layout, name: string, word: Term) => Term | null}
 */
export const project = (layout, name, word) => {
    if (constructorOf(...layout) === null) { return null }
    const field = layout[1].find(([, , v]) => typeof v !== 'bigint' && v[0] === name)
    if (field === undefined) { return null }
    const [place, width] = field
    return and(place === 0n ? word : shr(word, n(place)), n((1n << width) - 1n))
}

/**
 * Check physical identity before erasing a P2 or P3 signature to its carrier.
 * These tuples exist only inside the experiment.
 * @type {(expected: P2 | P3, actual: P2 | P3) => boolean}
 */
export const compatible = (expected, actual) => equal(expected, actual)

/** Check and lower the two candidate packed formers through the same constructor.
 * @type {(type: P2 | P3) => Fn | null}
 */
export const lower = type => {
    if (type[0] === 'packed') { return constructorOf(...type[1]) }
    const [, parts, layout] = type
    if (layout === 'flat') { return null }
    const f = constructorOf(...layout)
    return f !== null && equal(parts, f.params) ? f : null
}
