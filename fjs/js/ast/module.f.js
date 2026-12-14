/**
 * Common Foundation AST operations and resolved binding analysis.
 * Source admission, graph construction and serialization own their policies;
 * this module records the identities and facts those stages share.
 *
 * @module
 *
 * @import { Binding, BindingId, BindingEvent, BindingScope, Block, Entry, Function as FastFunction, FunctionTarget, Item, Key, Operator, Step, Value } from './types.ts'
 * @import { LogicalId } from '../../edag/types.ts'
 * @import { List, Result as ListResult } from '../../types/list/types.ts'
 * @import { PersistentMap } from '../../types/map/types.ts'
 */

import { generate } from '../../types/array/generate/module.f.js'
import { concat, next, reverse } from '../../types/list/module.f.js'
import { identity } from '../../types/function/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { empty as noPositions, mapGet, mapSet } from '../../types/map/module.f.js'
import { fromValues, values as setValues } from '../../types/set/module.f.js'

/** Store a declaration's position under its binding. @type {(positions: PersistentMap<BindingId, number>, declaration: { readonly id: BindingId }, position: number) => PersistentMap<BindingId, number>} */
const indexDeclaration = (positions, { id }, position) => mapSet(positions, id, position)

/**
 * Reassignment and nested references over the complete expanded source scope.
 * Initializations do not count as writes. A region is no capture boundary;
 * an ordinary nested source function is. No reachability optimization runs here.
 *
 * @type {(root: BindingScope) => readonly Binding[]}
 */
export const analyzeBindings = root => {
    /** @type {List<{ id: BindingId, owner: FunctionTarget }>} */
    let declarations = root.bindings.map(id => ({ id, owner: root.target }))
    /** @type {List<{ id: BindingId, scope: FunctionTarget, write: boolean }>} */
    let references = null
    /** @type {List<{ scope: FunctionTarget, event: BindingEvent }>} */
    let pending = root.events.map(event => ({ scope: root.target, event }))
    while (true) {
        /** @type {ListResult<{ scope: FunctionTarget, event: BindingEvent }>} */
        const item = next(pending)
        if (item === null) { break }
        /** @type {BindingEvent} */
        const event = item.first.event
        const scope = item.first.scope
        const rest = item.tail
        if (event[0] === 'function') {
            /** @type {BindingScope} */
            const child = event[1]
            declarations = concat(declarations)(child.bindings.map(id => ({ id, owner: child.target })))
            pending = concat(child.events.map(event => ({ scope: child.target, event })))(rest)
            continue
        }
        if (event[0] === 'region') {
            pending = concat(event[1].map(event => ({ scope, event })))(rest)
            continue
        }
        if (event[0] !== 'initialize') {
            references = { first: { id: event[1], scope, write: event[0] === 'write' }, tail: references }
        }
        pending = rest
    }
    const ordered = toArray(declarations)
    const positions = ordered.reduce(indexDeclaration, noPositions)
    // Stable grouping keeps each binding's source reference order. References
    // to declarations outside this scope sort after every declaration here.
    const grouped = toArray(reverse(references)).map(reference => ({
        ...reference, position: mapGet(positions, reference.id) ?? ordered.length,
    })).toSorted((a, b) => a.position - b.position)
    let cursor = 0
    /** @type {List<Binding>} */
    let facts = null
    for (let position = 0; position < ordered.length; position += 1) {
        const { id, owner } = ordered[Number(position)]
        let isMutable = false
        /** @type {List<FunctionTarget>} */
        let captures = null
        while (cursor < grouped.length && grouped[Number(cursor)].position === position) {
            const reference = grouped[Number(cursor)]
            isMutable = isMutable || reference.write
            if (reference.scope !== owner) { captures = { first: reference.scope, tail: captures } }
            cursor += 1
        }
        facts = { first: { id, isMutable, capturedBy: setValues(fromValues(toArray(reverse(captures)))) }, tail: facts }
    }
    return toArray(reverse(facts))
}

/**
 * A function's `length`: the parameters before the first that has a
 * default, every one where none has.
 *
 * @type {(fn: { readonly parameters: readonly unknown[], readonly defaults?: readonly unknown[] }) => number}
 */
export const lengthOf = fn => fn.parameters.length - (fn.defaults?.length ?? 0)

/**
 * Whether a function has a default other than `undefined`, which is what a
 * parameter past the `length` is where the call gave it no argument: the
 * function a reader that takes a parameter as its argument alone refuses.
 *
 * @type {(fn: { readonly defaults?: readonly unknown[] }) => boolean}
 */
export const hasDefault = fn => (fn.defaults ?? []).some(value => value !== undefined)

/**
 * The defaults of a function of `length` that has `count` parameters, each
 * of the ones past its `length` defaulting to `undefined`, which is what an
 * argument left out is read as: the field a function is made with, absent
 * where every parameter is counted.
 *
 * @type {(length: number, count: number) => { readonly defaults?: readonly undefined[] }}
 */
export const undefinedDefaults = (length, count) => count === length ? {} : { defaults: generate(count - length, () => undefined) }

/**
 * The spread tag belongs to item lists, never to an ordinary operand.
 *
 * @template T
 * @param {Item<T>} item
 * @returns {item is readonly ['...', T]}
 */
export const isSpread = item => item instanceof Array && item[0] === '...'

/** @type {<T, U>(map: (value: T, index: number) => U, offset: number) => (item: Item<T>, index: number) => Item<U>} */
const mapItem = (map, offset) => (item, index) => isSpread(item) ? ['...', map(item[1], offset + index)] : map(item, offset + index)

/** @type {<T, U>(map: (value: T, index: number) => U, index: number) => (key: Key<T>) => Key<U>} */
const mapKey = (map, index) => key => key instanceof Array ? ['Number', map(key[1], index)] : key

/** A computed key's operand; a literal key has none. @type {<T>(key: Key<T>) => readonly T[]} */
export const keyOperands = key => key instanceof Array ? [key[1]] : []

/**
 * @template T, U
 * @param {(value: T, index: number) => U} map
 * @param {number} offset
 * @returns {(step: Step<T>) => Step<U>}
 */
const mapStep = (map, offset) => step => {
    /** @type {readonly Step<U>[]} */
    let reversed = []
    /** @type {Step<T> | undefined} */
    let current = step
    let position = offset
    while (current !== undefined) {
        if (current[0] === '|.') {
            reversed = [['|.', mapKey(map, position)(current[1])], ...reversed]
            position += keyOperands(current[1]).length
        } else {
            const items = current[1].map(mapItem(map, position))
            reversed = [[current[0], items], ...reversed]
            position += items.length
        }
        current = current[2]
    }
    let result = reversed[0]
    for (const segment of reversed.slice(1)) {
        // Only the final segment can close its region with |!().
        const previous = /** @type {Exclude<Step<U>, readonly ['|!()', unknown]>} */ (segment)
        result = previous[0] === '|.' ? ['|.', previous[1], result] : [previous[0], previous[1], result]
    }
    return result
}

/**
 * Map value operands once, retaining operation metadata and chain structure.
 * The callback index is the operand's position in operatorOperands, including
 * repeated equal operands. This does not establish values or move regions.
 *
 * @template T, U
 * @param {(value: T, index: number) => U} map
 * @returns {(operator: Operator<T>) => Operator<U>}
 */
export const mapOperator = map => operator => {
    if (operator.length === 1) { return operator }
    switch (operator[0]) {
        case 'array': { return ['array', operator[1].map(mapItem(map, 0))] }
        case 'object': {
            /** @type {List<Entry<U>>} */
            let entries = null
            let offset = 0
            for (const entry of operator[1]) {
                const mapped = entry[0] === '...' ? /** @type {const} */ (['...', map(entry[1], offset)])
                    : /** @type {const} */ ([':', map(entry[1], offset), map(entry[2], offset + 1)])
                entries = { first: mapped, tail: entries }
                offset += entry[0] === '...' ? 1 : 2
            }
            return ['object', toArray(reverse(entries))]
        }
        case ',': { return [',', operator[1].map(map)] }
        case '()': { return ['()', map(operator[1], 0), operator[2].map(mapItem(map, 1))] }
        case 'memberPresent': { return ['memberPresent', map(operator[1], 0), mapKey(map, 1)(operator[2])] }
        case '.':
        case '?.': {
            const base = map(operator[1], 0)
            const key = mapKey(map, 1)(operator[2])
            return operator.length === 3 ? [operator[0], base, key] : [operator[0], base, key, mapStep(map, 1 + keyOperands(operator[2]).length)(operator[3])]
        }
        case '?.()': {
            const base = map(operator[1], 0)
            const items = operator[2].map(mapItem(map, 1))
            return operator.length === 3 ? ['?.()', base, items] : ['?.()', base, items, mapStep(map, 1 + items.length)(operator[3])]
        }
        case 'instanceof': { return ['instanceof', map(operator[1], 0), operator[2]] }
        case 'in': { return ['in', operator[1], map(operator[2], 0)] }
        case 'tryFold': { return ['tryFold', map(operator[1], 0), map(operator[2], 1), map(operator[3], 2), map(operator[4], 3)] }
        case '?:': { return ['?:', map(operator[1], 0), map(operator[2], 1), map(operator[3], 2)] }
        case '+':
        case '-': { return operator.length === 2 ? [operator[0], map(operator[1], 0)] : [operator[0], map(operator[1], 0), map(operator[2], 1)] }
        case '~':
        case '!':
        case 'typeof':
        case 'Boolean':
        case 'BigInt':
        case 'Number':
        case 'String': { return [operator[0], map(operator[1], 0)] }
        case '&&':
        case '||':
        case '??': { return [operator[0], map(operator[1], 0), map(operator[2], 1)] }
        default: { return [operator[0], map(operator[1], 0), map(operator[2], 1)] }
    }
}

/** An item's value operand, a spread's as its own. @type {<T>(item: Item<T>) => T} */
export const itemOperand = item => isSpread(item) ? item[1] : item

/**
 * @template T
 * @param {Step<T> | undefined} step
 * @returns {readonly T[]}
 */
const stepOperands = step => {
    /** @type {(item: Item<T>) => T} */
    const operand = itemOperand
    /** @type {readonly T[]} */
    let result = []
    let current = step
    while (current !== undefined) {
        result = [...result, ...(current[0] === '|.' ? keyOperands(current[1]) : current[1].map(operand))]
        current = current[2]
    }
    return result
}

/**
 * The immediate value operands, in stable source operand order. This includes
 * lazy operands without making them eager, and excludes names, tags and indices.
 *
 * @template T
 * @param {Operator<T>} operator
 * @returns {readonly T[]}
 */
export const operatorOperands = operator => {
    /** @type {(item: Item<T>) => T} */
    const operand = itemOperand
    // Explicit generic specialization keeps inference from choosing Item<T>
    // for the recursive chain union. This is the declared helper at T.
    const continuation = /** @type {typeof stepOperands<T>} */ (stepOperands)
    if (operator.length === 1) { return [] }
    switch (operator[0]) {
        case 'array': { return operator[1].map(operand) }
        case 'object': { return operator[1].flatMap(entry => entry[0] === '...' ? [entry[1]] : [entry[1], entry[2]]) }
        case ',': { return operator[1] }
        case '()': { return [operator[1], ...operator[2].map(operand)] }
        case 'memberPresent': { return [operator[1], ...keyOperands(operator[2])] }
        case '.':
        case '?.': { return [operator[1], ...keyOperands(operator[2]), ...(operator.length === 4 ? continuation(operator[3]) : [])] }
        case '?.()': { return [operator[1], ...operator[2].map(operand), ...(operator.length === 4 ? continuation(operator[3]) : [])] }
        case 'instanceof': { return [operator[1]] }
        case 'in': { return [operator[2]] }
        case 'tryFold': { return [operator[1], operator[2], operator[3], operator[4]] }
        case '?:': { return [operator[1], operator[2], operator[3]] }
        case '+':
        case '-': { return operator.length === 2 ? [operator[1]] : [operator[1], operator[2]] }
        case '~':
        case '!':
        case 'typeof':
        case 'Boolean':
        case 'BigInt':
        case 'Number':
        case 'String': { return [operator[1]] }
        default: { return [operator[1], operator[2]] }
    }
}

/**
 * How many leading operands of {@link operatorOperands} the operator
 * evaluates whenever it completes. The rest can be skipped: the arms of a
 * conditional, what follows the base of an optional access or call, and an
 * optional or closing step of a chain with every step after it.
 *
 * @template T
 * @param {Operator<T>} operator
 * @returns {number}
 */
export const unskipped = operator => {
    if (operator[0] === '?:' || operator[0] === '&&' || operator[0] === '||' || operator[0] === '??' || operator[0] === '?.' || operator[0] === '?.()') { return 1 }
    if (operator[0] !== '.' || operator.length === 3) { return operatorOperands(operator).length }
    let count = 1 + keyOperands(operator[2]).length
    /** @type {Step<T> | undefined} */
    let current = operator[3]
    while (current !== undefined && (current[0] === '|.' || current[0] === '|()')) {
        count += current[0] === '|.' ? keyOperands(current[1]).length : current[1].length
        current = current[2]
    }
    return count
}

/** A nullish test of an established value; `undefined` is the primitive, whatever a source name shadows. @type {(read: Value) => Value} */
export const nullishTest = read => ['?:', ['===', read, null], true, ['===', read, undefined]]

/** @type {(value: Value) => Block} */
const yielded = value => ({ statements: [], exit: ['yield', [value]] })

/**
 * A logical operator as the block of the conditional it selects with, its
 * left value named `id`: `&&` takes the right operand where that value is
 * truthy, `||` where it is not, and `??` where it is nullish; the other arm
 * is the left value itself. For a pass that has to give the right operand a
 * region of its own, where the operator has only an operand.
 *
 * @type {(tag: LogicalId, left: Value, right: Value, id: BindingId) => Block}
 */
export const logicalChoice = (tag, left, right, id) => {
    /** @type {Value} */
    const read = ['ref', id]
    return { statements: [['define', id, left, 'required']],
        exit: ['yield', [['if', tag === '??' ? nullishTest(read) : read, yielded(tag === '||' ? read : right), yielded(tag === '||' ? right : read)]]] }
}

/**
 * Shared spelling of the internal fold. The parser recognizes this exact
 * function and the marked printer tags its keywords and array indices.
 * @type {(keyword: (word: string) => string, number: (index: string) => string) => string}
 */
export const tryFoldSourceWith = (keyword, number) => [
    '(step,complete,source,initial)=>{',
    `${keyword('let')} state=initial;`,
    `${keyword('for')}(${keyword('const')} item of (source ${keyword('instanceof')} Array?source:[...source])){`,
    `${keyword('const')} iteration=step(item,state);`,
    `${keyword('if')}(iteration[${number('0')}]){${keyword('return')} iteration[${number('1')}];}`,
    `state=iteration[${number('1')}];`,
    `}${keyword('return')} complete(state);}`,
].join('')

/** JavaScript template recognized by the parser. */
export const tryFoldSource = tryFoldSourceWith(identity, identity)
