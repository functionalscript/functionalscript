/**
 * A tree of data as one text. A compiler lowers a string in no time, but a
 * literal of thousands of nested arrays takes it more than its square, so
 * [L1](../module.f.js) is held packed and unpacked where a program starts.
 *
 * A value follows its parts, so that a stack alone reads it. A line is a
 * letter and its operand:
 *
 * | line  | value                                                    |
 * |-------|----------------------------------------------------------|
 * | `s…`  | the string `…`                                           |
 * | `i…`  | the safe integer `…`                                     |
 * | `l3`  | `literals[3]`                                            |
 * | `n`, `u`, `t`, `f` | `null`, `undefined`, `true`, `false`        |
 * | `a3`  | an array of the 3 values before                          |
 * | `oa,b` | an object of `a` and `b`, the 2 values before          |
 * | `=3`  | the value before, which has the name 3 from here on      |
 * | `@3`  | the value named 3, the same reference                    |
 *
 * Keys have no comma and no line break.
 *
 * @module
 *
 * @import { List } from '../../../../../types/list/types.ts'
 * @import { PersistentMap } from '../../../../../types/map/types.ts'
 * @import { RefMap } from '../../../../../types/ref_map/types.ts'
 * @import { _Items, _Stack } from './private.ts'
 * @import { Packed } from './types.ts'
 */

import { assert } from '../../../../../asserts/module.f.js'
import { toArray } from '../../../../../types/list/alt/module.f.js'
import { empty as noNames, mapGet, mapSet } from '../../../../../types/map/module.f.js'
import { empty as noRefs } from '../../../../../types/ref_map/module.f.js'

/** The items before `tail`. @type {<T>(items: readonly T[], tail: List<T>) => List<T>} */
const before = (items, tail) => items.reduceRight((/** @type {List<any>} */ rest, first) => ({ first, tail: rest }), tail)

/** The parts of a node, in order. @type {(node: object) => readonly unknown[]} */
const partsOf = node => node instanceof Array ? node : Object.values(node)

/** @type {(value: unknown) => value is object} */
const isNode = value => typeof value === 'object' && value !== null

/** Which nodes of `value` are met more than once: those have `true`. @type {(value: unknown) => RefMap} */
const sharedOf = value => {
    /** @type {List<unknown>} */
    let work = { first: value, tail: null }
    let met = noRefs
    while (work !== null) {
        const node = /** @type {{ readonly first: unknown }} */ (work).first
        work = /** @type {{ readonly tail: List<unknown> }} */ (work).tail
        if (!isNode(node)) { continue }
        const seen = met(node)[0] !== undefined
        met = met(node, seen)[1]
        if (!seen) { work = before(partsOf(node), work) }
    }
    return met
}

/** The line of a primitive, or `null` where it goes to the literals. @type {(x: unknown) => string | null} */
const primitiveLine = x =>
    x === null ? 'n'
    : x === undefined ? 'u'
    : x === true ? 't'
    : x === false ? 'f'
    : typeof x === 'string' && !x.includes('\n') ? `s${x}`
    : typeof x === 'number' && Number.isSafeInteger(x) && !Object.is(x, -0) ? `i${x}`
    : null

/** The line that ends a node, after its parts. @type {(node: object) => string} */
const nodeLine = node => {
    if (node instanceof Array) { return `a${node.length}` }
    const keys = Object.keys(node)
    assert(keys.every(key => key !== '' && !key.includes(',') && !key.includes('\n')), keys)
    return `o${keys.join(',')}`
}

/** Packs `value`, a tree with shared nodes. @type {(value: unknown) => Packed} */
export const pack = value => {
    const shared = sharedOf(value)
    /** @type {_Items} */
    let work = { first: [value, false], tail: null }
    /** @type {List<string>} */
    let lines = null
    /** @type {List<unknown>} */
    let literals = null
    let literalCount = 0
    let names = noRefs
    let nameCount = 0
    while (work !== null) {
        const { first: [x, ended], tail } = /** @type {NonNullable<_Items>} */ (work)
        work = tail
        if (!isNode(x)) {
            const line = primitiveLine(x)
            lines = { first: line ?? `l${literalCount}`, tail: lines }
            if (line === null) {
                literals = { first: x, tail: literals }
                literalCount += 1
            }
            continue
        }
        const name = names(x)[0]
        if (name !== undefined) {
            lines = { first: `@${name}`, tail: lines }
        } else if (!ended) {
            work = partsOf(x).reduceRight(/** @type {(rest: _Items, part: unknown) => _Items} */ ((rest, part) => ({ first: [part, false], tail: rest })), { first: [x, true], tail: work })
        } else {
            lines = { first: nodeLine(x), tail: lines }
            if (shared(x)[0] === true) {
                lines = { first: `=${nameCount}`, tail: lines }
                names = names(x, nameCount)[1]
                nameCount += 1
            }
        }
    }
    return { text: toArray(lines).toReversed().join('\n'), literals: toArray(literals).toReversed() }
}

/** The value that {@link pack} packed. @type {(packed: Packed) => unknown} */
export const unpack = ({ text, literals }) => {
    /** @type {_Stack} */
    let stack = null
    /** @type {PersistentMap<string, unknown>} */
    let names = noNames
    /** Takes the `count` values before, in their order. @type {(from: _Stack, count: number) => readonly [readonly unknown[], _Stack]} */
    const taken = (from, count) => {
        /** @type {List<unknown>} */
        let items = null
        let rest = from
        for (let left = count; left > 0; left -= 1) {
            const { first, tail } = /** @type {NonNullable<_Stack>} */ (rest)
            items = { first, tail: items }
            rest = tail
        }
        return [toArray(items), rest]
    }
    for (const line of text.split('\n')) {
        const tag = line.slice(0, 1)
        const operand = line.slice(1)
        if (tag === '=') {
            names = mapSet(names, operand, /** @type {NonNullable<_Stack>} */ (stack).first)
        } else if (tag === 'a') {
            const [items, rest] = taken(stack, Number(operand))
            stack = { first: items, tail: rest }
        } else if (tag === 'o') {
            const keys = operand === '' ? [] : operand.split(',')
            const [items, rest] = taken(stack, keys.length)
            stack = { first: Object.fromEntries(keys.map((key, k) => [key, items[Number(k)]])), tail: rest }
        } else {
            stack = {
                first: tag === 's' ? operand
                    : tag === 'i' ? Number(operand)
                    : tag === '@' ? mapGet(names, operand)
                    : tag === 'l' ? literals[Number(operand)]
                    : tag === 'n' ? null
                    : tag === 'u' ? undefined
                    : tag === 't',
                tail: stack,
            }
        }
    }
    return /** @type {NonNullable<_Stack>} */ (stack).first
}
