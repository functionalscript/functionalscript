/**
 * Plan source patterns before binding analysis, preserving tokens and original
 * identities. The parser supplies source legality; this owner chooses ordered
 * reads, iterable copies, empty-pattern checks and hidden temporary bindings.
 *
 * @module
 *
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { List } from '../../../../types/list/types.ts'
 * @import { OrderedMap } from '../../../../types/ordered_map/types.ts'
 * @import { ParseError } from '../../../../compiler/parser/types.ts'
 * @import { BindingElement, BindingProperty, BindingTarget, Discard } from '../../../../compiler/parser/syntax/types.ts'
 * @import { ModuleTokenWithMetadata } from '../../../../compiler/tokenizer/types.ts'
 * @import { BindingId } from '../../types.ts'
 * @import { PatternPlan, Policy } from './types.ts'
 * @import { Pending, Read, Stack } from './private.ts'
 */

import { error, ok } from '../../../../types/result/module.f.js'
import { reverse } from '../../../../types/list/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { at, empty, setReplace } from '../../../../types/ordered_map/module.f.js'
import { hasEntry } from '../../../../types/object/entry/module.f.js'
import { pushAll } from '../../../../types/stack_walk/module.f.js'

/**
 * A source binding is numbered by where its token stands in the module:
 * the line above the column, a line holding fewer than `2 ** 32` columns.
 * No two tokens stand in one place, so no two bindings of a module have
 * one number, and a pattern planned twice is numbered alike. The number is
 * negative: the bindings made from the source are counted from zero, and
 * are apart from every source binding whatever the layout of the text.
 *
 * @type {(token: ModuleTokenWithMetadata, offset?: number) => BindingId}
 */
export const sourceBinding = (token, offset = 0) => ({ index: -(token.metadata.line * 0x1_0000_0000 + token.metadata.column + offset) })

/** @type {(rest: Stack, top: Pending) => Stack} */
const pushed = (rest, top) => ({ top, rest })

/** @type {(pending: Stack, list: readonly BindingProperty[], parent: number | ModuleTokenWithMetadata) => Stack} */
const properties = (pending, list, parent) => pushed(pending, { properties: list, index: 0, parent, excluded: null })

/**
 * One structural walk follows document order: a property key precedes its
 * target, and an elision holds its position without introducing a read.
 * Namespace members are already values, so they introduce no source read.
 *
 * @type {(policy: Policy) => (target: BindingTarget | Discard, namespace: ModuleTokenWithMetadata | null) => Result<PatternPlan, ParseError>}
 */
export const planPattern = policy => (target, namespace) => {
    if (target[0] === 'discard') { return ok({ reads: [{ source: null, spread: false }], names: [], ids: [sourceBinding(target[1])], metadata: target[1].metadata }) }
    /** @type {Stack} */
    let pending = namespace === null || target[0] !== 'object' ? pushed(null, { target, source: null }) : properties(null, target[2], namespace)
    /** @type {List<Read>} */
    let reads = null
    /** @type {List<readonly [ModuleTokenWithMetadata, number]>} */
    let names = null
    // one binding for each read, numbered by the read's own token
    /** @type {List<BindingId>} */
    let ids = null
    /** @type {OrderedMap<boolean>} */
    let seen = empty
    let count = 0
    while (pending !== null) {
        /** @type {Pending} */
        const item = pending.top
        pending = pending.rest
        if (hasEntry(item, 'properties')) {
            const { properties: list, index, parent, excluded } = item
            if (index === list.length) { continue }
            const property = list[Number(index)]
            if (property instanceof Array) {
                if (property[3] !== undefined) { return error(policy.refused('restComma', property[3])) }
                if (property[2][0] !== 'name') { return error(policy.refused('invalid', property[2][1])) }
                if (typeof parent !== 'number') { return error(policy.refused('namespaceRest', property[1])) }
                pending = pushed(pending, { target: property[2], source: ['object-rest', parent, toArray(reverse(excluded))] })
                continue
            }
            const { key, target: element } = property
            if (key instanceof Array) { return error(policy.refused('computed', key[2])) }
            if (typeof parent === 'number') {
                const found = policy.key(key)
                if (found[0] === 'error') { return found }
                pending = pushed(pushed(pending, { ...item, index: index + 1, excluded: { first: String(found[1]), tail: excluded } }),
                    { target: element, source: [parent, found[1]] })
            } else {
                const found = policy.namespaceMember(parent, key)
                if (found[0] === 'error') { return found }
                pending = pushed(pushed(pending, { ...item, index: index + 1 }), { target: element, source: found[1] })
            }
            continue
        }
        if (hasEntry(item, 'element')) {
            const { element, source } = item
            if (element[0] === '...') {
                if (element[3] !== undefined) { return error(policy.refused('restComma', element[3])) }
                pending = pushed(pending, { target: element[2], source: ['slice', source[0], source[1]] })
            } else if (element[0] !== 'elision') { pending = pushed(pending, { target: element, source }) }
            continue
        }
        const { target: current, source } = item
        const fallback = item.default === undefined ? {} : { default: item.default }
        switch (current[0]) {
            case '=': {
                pending = pushed(pending, { target: current[1], source, default: { value: current[3] } })
                break
            }
            case 'invalid': { return error(policy.refused('invalid', current[1])) }
            case 'name': {
                const found = policy.bindingName(current[1])
                if (found[0] === 'error') { return found }
                const word = found[1]
                if (at(word)(seen) !== null) { return error(policy.refused('duplicate', current[1])) }
                seen = setReplace(word)(true)(seen)
                reads = { first: { source, spread: false, ...fallback }, tail: reads }
                names = { first: [current[1], count], tail: names }
                ids = { first: sourceBinding(current[1]), tail: ids }
                count += 1
                break
            }
            case 'array': {
                const parent = count
                reads = { first: { source, spread: true, ...fallback }, tail: reads }
                ids = { first: sourceBinding(current[1]), tail: ids }
                count += 1
                pending = pushAll(current[2].map((element, index) => /** @type {Pending} */ ({ element, source: [parent, index] })), pending)
                break
            }
            case 'object': {
                const parent = count
                reads = { first: { source, spread: false, ...fallback }, tail: reads }
                ids = { first: sourceBinding(current[1]), tail: ids }
                count += 1
                // the check of an empty pattern has no token of its own: it
                // takes the place after the brace, where no token stands
                if (current[2].length === 0) {
                    reads = { first: { source: [parent, 'length'], spread: false }, tail: reads }
                    ids = { first: sourceBinding(current[1], 1), tail: ids }
                    count += 1
                }
                pending = properties(pending, current[2], parent)
                break
            }
        }
    }
    return ok({ reads: toArray(reverse(reads)), names: toArray(reverse(names)), ids: toArray(reverse(ids)), metadata: target[0] === '=' ? target[2].metadata : target[1].metadata })
}
