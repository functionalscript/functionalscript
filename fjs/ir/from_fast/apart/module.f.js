/**
 * Arrays that a function only takes apart. A function that makes an array
 * and then reads nothing of it but items at written indices does not need
 * the array: each such read is the item that was written there. The
 * lowering runs {@link apart} over the FAST it is given, before anything
 * else, so that no block of the heap is made for such an array.
 *
 * Three rewrites, each of which keeps what is evaluated and in what order:
 *
 * - a function of no parameter that answers one of several arrays and is
 *   called once, where it is made, is the value it answers;
 * - a definition whose value is one of several arrays, chosen by
 *   conditions, moves what follows it under the same conditions, where a
 *   short rest of the block reads the array by index alone: each copy of
 *   the rest then knows which array it reads;
 * - a definition of one array that is read by index alone is a definition
 *   for each item that is not a reading already, and each read is its item.
 *   What then compares two written strings is the answer, and a choice by a
 *   written boolean is the arm it chooses.
 *
 * The source of all three is a loop whose body returns out of a `switch`:
 * the normalized body answers `['normal', [state…]]` or `['return', value]`
 * through a function called at once, the loop reads the tag, and takes the
 * state out into a second array. That was three arrays for each step of a
 * binary search; it is none.
 *
 * A binding is its number, declared once. What the pass declares is
 * numbered after every binding of the tree, in a range that belongs to the
 * binding it replaces, so the pass needs no counter.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Statement, Value } from '../../../js/ast/types.ts'
 * @import { PersistentMap } from '../../../types/map/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { _Known, _Use, _Uses, _Work } from './private.ts'
 */

import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { isSpread } from '../../../js/ast/module.f.js'
import { children, countNodes, foldNodes, mapBlocks, mapOwnBlocks, mapOwnValues, mapValues } from '../../../js/ast/control/module.f.js'
import { idFrom } from '../../../js/ast/by_id/module.f.js'
import { after, declared, renamed } from '../../../js/ast/unique/module.f.js'
import { prepend } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { empty, mapEntries, mapGet, mapSet, size } from '../../../types/map/module.f.js'

/** How many numbers belong to one replaced binding, and so one more than the items of an array that is taken apart. */
const width = /** @type {const} */ (64)

/** How many nodes the rest of a block may have to be copied under each condition. */
const restLimit = /** @type {const} */ (64)

/** How many arrays a definition may choose from. */
const leafLimit = /** @type {const} */ (8)

/** How often a function is looked over again for what the last look left to take apart. */
const rounds = /** @type {const} */ (4)

/** No binding is numbered past this. */
const idLimit = 2 ** 52

/** Whether a value is read without evaluating anything. @type {(v: Value) => boolean} */
const atom = v => !(v instanceof Array) || v[0] === 'ref'

/** The items of an array literal with no spread and fewer items than `width`, or null. @type {(v: Value) => readonly Value[] | null} */
const itemsOf = v => v instanceof Array && v[0] === 'array' && v[1].length < width && v[1].every(item => !isSpread(item))
    ? /** @type {readonly Value[]} */ (v[1]) : null

/** The one value that a block with no statement yields, in an array, or null. @type {(b: Block) => readonly [Value] | null} */
const yielded = ({ statements, exit }) => statements.length === 0 && exit[0] === 'yield' && exit[1].length === 1 ? [exit[1][0]] : null

/**
 * The arrays that a value is one of, where it is an array or a choice of
 * such values by conditions, and they are no more than `room`; else null.
 *
 * @type {(v: Value, room: number) => readonly (readonly Value[])[] | null}
 */
const leavesOf = (v, room) => {
    if (room <= 0) { return null }
    const items = itemsOf(v)
    if (items !== null) { return [items] }
    if (!(v instanceof Array) || v[0] !== 'if') { return null }
    const yes = yielded(v[2])
    const no = yielded(v[3])
    if (yes === null || no === null) { return null }
    const first = leavesOf(yes[0], room - 1)
    if (first === null) { return null }
    const second = leavesOf(no[0], room - first.length)
    return second === null ? null : [...first, ...second]
}

/** A block that yields one value. @type {(v: Value) => Block} */
const yielding = v => ({ statements: [], exit: ['yield', [v]] })

/** How many functions a value makes and how many returns it holds, none of which may stand in another function than it does. */
const bound = countNodes(node => node instanceof Array ? node[0] === 'function'
    : typeof node === 'object' && node !== null && node.exit[0] === 'return')

/**
 * The value that a function answers, with what it captures in place of its
 * captures' bindings, where the function takes nothing, only answers one of
 * several arrays, captures only readings, makes no function and has no
 * other return; else null.
 *
 * @type {(v: Value) => readonly [Value] | null}
 */
const answerOf = v => {
    if (!(v instanceof Array) || v[0] !== 'function') { return null }
    const { parameters, rest, self, group, body, captures } = v[1]
    if (parameters.length !== 0 || rest !== null || self !== null || group !== undefined) { return null }
    if (body.statements.length !== 0 || body.exit[0] !== 'return') { return null }
    const answer = body.exit[2]
    if (leavesOf(answer, leafLimit) === null || bound(answer) !== 0 || !captures.every(c => atom(c.value))) { return null }
    const given = captures.reduce((m, c) => mapSet(m, c.binding, [c.value]), /** @type {PersistentMap<BindingId, readonly [Value]>} */ (empty))
    /** A captured value may be `undefined`, so each is in an array. @type {(x: Value) => Value} */
    const filled = x => {
        const value = x instanceof Array && x[0] === 'ref' ? mapGet(given, x[1]) : undefined
        return value === undefined ? x : value[0]
    }
    const { exit } = mapValues(filled)(yielding(answer))
    assert(exit[0] === 'yield')
    return [exit[1][0]]
}

/** Whether a definition's value may be one that the pass rewrites: an array, a choice, a function or a call. @type {(v: Value) => boolean} */
const shaped = v => v instanceof Array && (v[0] === 'array' || v[0] === 'if' || v[0] === 'function' || v[0] === '()')

/**
 * The uses after one more node of a function: a block enters the bindings
 * that its definitions make, where the pass may rewrite them, and a reading
 * or an item at a written index counts for its binding. The walk meets a
 * block before what it holds, so a binding is entered before it is read.
 *
 * @type {(base: number) => (uses: _Uses, node: Value | Block) => _Uses}
 */
const noted = base => (uses, node) => {
    if (node === null || typeof node !== 'object') { return uses }
    if (!(node instanceof Array)) {
        return node.statements.reduce((u, s) => s[0] === 'define' && s[3] === 'required' && (shaped(s[2]) || s[1] >= base)
            ? mapSet(u, s[1], { reads: 0, parts: 0, high: -1, made: s[2] }) : u, uses)
    }
    if (node[0] === 'ref') {
        const use = mapGet(uses, node[1])
        return use === undefined ? uses : mapSet(uses, node[1], { ...use, reads: use.reads + 1 })
    }
    if (node[0] !== '.' || node.length !== 3) { return uses }
    const [, from, key] = node
    if (!(from instanceof Array) || from[0] !== 'ref' || typeof key !== 'number' || !Number.isInteger(key) || key < 0) { return uses }
    const use = mapGet(uses, from[1])
    return use === undefined ? uses : mapSet(uses, from[1], { ...use, parts: use.parts + 1, high: key > use.high ? key : use.high })
}

/** Whether every reading of a binding is an item at a written index below `length`, and there is one. @type {(use: _Use | undefined, length: number) => boolean} */
const apartOnly = (use, length) => use !== undefined && use.parts > 0 && use.reads === use.parts && use.high < length

/** The first number of the range that belongs to a binding, or null where the range would pass `idLimit`. @type {(base: number, id: BindingId) => number | null} */
const rangeOf = (base, id) => {
    const first = base + id * width
    return first + width < idLimit ? first : null
}

/**
 * Whether a block has no more than `restLimit` nodes and neither a loop
 * nor a function among them: what may be copied. The walk stops at the
 * first node past the limit.
 *
 * @type {(block: Block) => boolean}
 */
const copyable = block => {
    /** @type {_Work} */
    let work = { first: block, tail: null }
    let seen = 0
    while (work !== null) {
        /** @type {NonNullable<_Work>} */
        const link = work
        /** @type {Value | Block} */
        const node = link.first
        seen = seen + 1
        if (seen > restLimit) { return false }
        if (node !== null && typeof node === 'object') {
            if (node instanceof Array) {
                if (node[0] === 'function') { return false }
            } else if (node.exit[0] === 'loop' || node.statements.some(s => s[0] === 'loop')) { return false }
        }
        work = prepend(children(node), link.tail)
    }
    return true
}

/** How a block ends, where its rest may move under conditions: the rest yields nothing or leaves a loop, or it hands on one value. @type {(exit: Exit) => 'statement' | 'value' | null} */
const endOf = exit => exit[0] === 'break' || exit[0] === 'continue' ? 'statement'
    : exit[0] === 'return' || exit[0] === 'throw' ? 'value'
        : exit[0] !== 'yield' ? null
            : exit[1].length === 0 ? 'statement' : exit[1].length === 1 ? 'value' : null

/** The one value that an exit hands on. @type {(exit: Exit) => Value} */
const valueOf = exit => {
    assert(exit[0] === 'return' || exit[0] === 'throw' || exit[0] === 'yield')
    return exit[0] === 'return' ? exit[2] : exit[0] === 'throw' ? exit[1] : exit[1][0]
}

/** An exit that hands on `v` as `exit` handed its one value on. @type {(exit: Exit, v: Value) => Exit} */
const withValue = (exit, v) => {
    assert(exit[0] === 'return' || exit[0] === 'throw' || exit[0] === 'yield')
    return exit[0] === 'return' ? ['return', exit[1], v] : exit[0] === 'throw' ? ['throw', v] : ['yield', [v]]
}

/**
 * A block whose definition at `index` chooses one of several arrays, with
 * the rest of the block moved under the conditions of the choice, a copy
 * for each array: the copy's own definition makes that array, under a
 * number of its own, as each binding that the rest declares has one in each
 * copy. Null where the definition is not such a choice, where the rest
 * reads the binding in another way than by a written index that every array
 * has, or where the rest is long, holds a loop or a function, or ends in a
 * way that a copy cannot.
 *
 * @type {(base: number, uses: _Uses, block: Block, index: number) => Block | null}
 */
const moved = (base, uses, { statements, exit }, index) => {
    const s = statements[Number(index)]
    if (s[0] !== 'define' || s[3] !== 'required') { return null }
    const [, id, value] = s
    const leaves = leavesOf(value, leafLimit)
    const end = endOf(exit)
    const first = rangeOf(base, id)
    if (leaves === null || leaves.length < 2 || end === null || first === null) { return null }
    if (!apartOnly(mapGet(uses, id), leaves.reduce((/** @type {number} */ n, items) => items.length < n ? items.length : n, width))) { return null }
    /** @type {Block} */
    const rest = { statements: statements.slice(index + 1), exit }
    if (!copyable(rest)) { return null }
    const from = /** @type {const} */ ([id, ...declared(rest)])
    if (leaves.length * from.length > width) { return null }
    /** The copy of the rest for the array of a number. @type {(k: number) => Block} */
    const copy = k => {
        const to = from.map((_, i) => first + k * from.length + i)
        const own = renamed(idFrom(from.map((id, i) => [id, to[Number(i)]])), null)(rest)
        return {
            statements: [['define', to[0], ['array', leaves[Number(k)]], 'required'], ...own.statements],
            exit: end === 'statement' ? own.exit : ['yield', [valueOf(own.exit)]],
        }
    }
    /** The block of a choice, and the number of the next array. @type {(v: Value, k: number) => readonly [Block, number]} */
    const grown = (v, k) => {
        if (itemsOf(v) !== null) { return [copy(k), k + 1] }
        assert(v instanceof Array && v[0] === 'if')
        const [yes, afterYes] = grown(valueOf(v[2].exit), k)
        const [no, afterNo] = grown(valueOf(v[3].exit), afterYes)
        return [end === 'statement' ? { statements: [['if', [], v[1], yes, no]], exit: ['yield', []] } : yielding(['if', v[1], yes, no]), afterNo]
    }
    const [chosen] = grown(value, 0)
    const before = statements.slice(0, index)
    return end === 'statement' ? { statements: [...before, ...chosen.statements], exit: chosen.exit }
        : { statements: before, exit: withValue(exit, valueOf(chosen.exit)) }
}

/**
 * A block with each function that it makes and that is called once, with
 * nothing, where a definition of the block calls it, in place of the call, where the
 * function only answers one of several arrays; and then with the last
 * definition that {@link moved} takes, moved.
 *
 * @type {(base: number, uses: _Uses) => (block: Block) => Block}
 */
const chosen = (base, uses) => block => {
    // A function of a block around stays there, so its answer here would declare what it declares a second time.
    const own = block.statements.reduce((m, s) => s[0] === 'define' ? mapSet(m, s[1], true) : m, /** @type {PersistentMap<BindingId, boolean>} */ (empty))
    /** The function that a statement calls, with its answer. @type {(s: Statement) => readonly [BindingId, Value] | null} */
    const called = s => {
        if (s[0] !== 'define' || s[3] !== 'required' || !(s[2] instanceof Array) || s[2][0] !== '()' || s[2].length !== 3 || s[2][2].length !== 0) { return null }
        const callee = s[2][1]
        if (!(callee instanceof Array) || callee[0] !== 'ref') { return null }
        const use = mapGet(uses, callee[1])
        if (use === undefined || use.reads !== 1 || mapGet(own, callee[1]) !== true) { return null }
        const answer = answerOf(use.made)
        return answer === null ? null : [callee[1], answer[0]]
    }
    const calls = block.statements.map(called)
    const gone = calls.reduce((m, c) => c === null ? m : mapSet(m, c[0], true), /** @type {PersistentMap<BindingId, boolean>} */ (empty))
    /** @type {Block} */
    const inlined = size(gone) === 0 ? block : {
        statements: block.statements.flatMap(/** @returns {readonly Statement[]} */ (s, k) => {
            if (s[0] !== 'define') { return [s] }
            const c = calls[Number(k)]
            return c !== null ? [['define', s[1], c[1], 'required']] : mapGet(gone, s[1]) === true ? [] : [s]
        }),
        exit: block.exit,
    }
    let index = inlined.statements.length - 1
    const low = index - restLimit
    while (index >= 0 && index > low) {
        const result = moved(base, uses, inlined, index)
        if (result !== null) { return result }
        index = index - 1
    }
    return inlined
}

/**
 * Whether {@link chosen} may change a block of a function with these uses:
 * one of its definitions makes a function that only answers arrays, or
 * chooses one of several arrays. Where none does, no call is a function's
 * answer and no rest of a block moves, so each block stays as it is.
 *
 * @type {(uses: _Uses) => boolean}
 */
const choosing = uses => mapEntries(uses).some(([, { made }]) => answerOf(made) !== null || (leavesOf(made, leafLimit)?.length ?? 0) > 1)

/** The statements of the parts of a block, the last part first in the list. @type {(parts: List<readonly Statement[]>) => readonly Statement[]} */
const flat = parts => toArray(parts).toReversed().flat()

/** The arm that a statement chooses by a written boolean, where the arm does not end in a loop. @type {(s: Statement) => Block | null} */
const armOf = s => {
    if (s[0] !== 'if' || typeof s[2] !== 'boolean') { return null }
    const arm = s[2] ? s[3] : s[4]
    return arm.exit[0] === 'loop' ? null : arm
}

/**
 * A block's statements with each choice by a written boolean replaced by
 * the arm it chooses: the arm's statements, then a definition for each
 * value that the arm yields; where the arm leaves, the block ends as the
 * arm does. An arm that ends in a loop stays under its choice.
 *
 * @type {(block: Block) => Block}
 */
const decided = block => {
    if (!block.statements.some(s => armOf(s) !== null)) { return block }
    /** @type {List<readonly Statement[]>} */
    let parts = null
    for (const s of block.statements) {
        const arm = armOf(s)
        if (arm === null) {
            parts = { first: [s], tail: parts }
        } else {
            const { exit } = arm
            if (exit[0] !== 'yield') { return { statements: [...flat(parts), ...arm.statements], exit } }
            assert(s[0] === 'if')
            const names = s[1]
            parts = { first: [...arm.statements, ...names.map(/** @returns {Statement} */ (id, k) => ['define', id, exit[1][Number(k)], 'required'])], tail: parts }
        }
    }
    return { statements: flat(parts), exit: block.exit }
}

/** A reading of a binding that only names another reading is that reading. @type {(same: _Known[0], v: Value) => Value} */
const settledIn = (same, v) => v instanceof Array && v[0] === 'ref' && mapGet(same, v[1]) !== undefined ? mapGet(same, v[1]) : v

/**
 * A function's body with each array that it only takes apart taken apart,
 * and each definition of the pass that only names a reading replaced by
 * the reading: one look. Null where the look finds nothing.
 *
 * `uses` is what {@link noted} finds of the body.
 *
 * @type {(base: number, body: Block, uses: _Uses) => Block | null}
 */
const taken = (base, body, uses) => {
    /** @type {_Known} */
    const none = [empty, empty]
    const [same, parts] = mapEntries(uses).reduce((/** @type {_Known} */ [same, parts], [id, use]) => {
        const items = itemsOf(use.made)
        const first = rangeOf(base, id)
        return items !== null && first !== null && apartOnly(use, items.length)
            ? [same, mapSet(parts, id, items.map((item, k) => atom(item) ? settledIn(same, item) : ['ref', first + k]))]
            : id >= base && atom(use.made) && use.made !== undefined ? [mapSet(same, id, settledIn(same, use.made)), parts]
                : [same, parts]
    }, none)
    /** @type {(v: Value) => Value} */
    const settled = v => settledIn(same, v)
    if (size(same) === 0 && size(parts) === 0) { return null }
    /** @type {(v: Value) => Value} */
    const value = v => {
        if (!(v instanceof Array)) { return v }
        if (v[0] === 'ref') { return settled(v) }
        if ((v[0] === '===' || v[0] === '!==') && typeof v[1] === 'string' && typeof v[2] === 'string') { return (v[1] === v[2]) === (v[0] === '===') }
        if (v[0] === 'if' && typeof v[1] === 'boolean') {
            const arm = v[1] ? v[2] : v[3]
            const one = yielded(arm)
            return one === null ? ['block', arm] : one[0]
        }
        if (v[0] !== '.' || v.length !== 3) { return v }
        const [, from, key] = v
        if (!(from instanceof Array) || from[0] !== 'ref' || typeof key !== 'number') { return v }
        const items = mapGet(parts, from[1])
        return items === undefined ? v : items[Number(key)]
    }
    /** @type {(block: Block) => Block} */
    const statements = block => decided({
        statements: block.statements.flatMap(/** @returns {readonly Statement[]} */ s => {
            if (s[0] !== 'define') { return [s] }
            if (mapGet(same, s[1]) !== undefined) { return [] }
            if (mapGet(parts, s[1]) === undefined) { return [s] }
            const was = assertNotNullish(itemsOf(assertNotNullish(mapGet(uses, s[1])).made))
            const now = assertNotNullish(itemsOf(s[2]))
            const first = assertNotNullish(rangeOf(base, s[1]))
            return was.flatMap(/** @returns {readonly Statement[]} */ (item, k) => atom(item) ? [] : [['define', first + k, now[Number(k)], 'required']])
        }),
        exit: block.exit,
    })
    return mapOwnBlocks(statements)(mapOwnValues(value)(body))
}

/**
 * A function's body with the functions called once and the choices of
 * arrays that {@link chosen} takes, and then with each array that the body
 * only takes apart taken apart, looked over until a look finds nothing or
 * `rounds` looks are made.
 *
 * @type {(base: number) => (body: Block) => Block}
 */
const body = base => block => {
    const find = foldNodes(noted(base), /** @type {_Uses} */ (empty))
    const uses = find(block)
    let current = choosing(uses) ? mapOwnBlocks(chosen(base, uses))(block) : block
    let known = current === block ? uses : find(current)
    for (let round = 0; round < rounds; round = round + 1) {
        const next = taken(base, current, known)
        if (next === null) { return current }
        current = next
        known = find(current)
    }
    return current
}

/**
 * Whether the pass leaves each function under a node as it is, the
 * functions that their bodies make among them: `each` answers the very body
 * that it was given.
 *
 * @type {(each: (body: Block) => Block) => (root: Value | Block) => boolean}
 */
const settled = each => root => {
    /** @type {_Work} */
    let work = { first: root, tail: null }
    let still = true
    while (work !== null && still) {
        /** @type {NonNullable<_Work>} */
        const link = work
        /** @type {Value | Block} */
        const node = link.first
        const made = node instanceof Array && node[0] === 'function' ? node[1].body : null
        still = made === null || each(made) === made
        work = prepend(children(node), made === null ? link.tail : { first: made, tail: link.tail })
    }
    return still
}

/**
 * A module of FAST with each array that a function only takes apart taken
 * apart, in each function of the module and in the module's own block.
 *
 * @type {(fast: Block) => Block}
 */
export const apart = fast => {
    const each = body(after(fast))
    const still = settled(each)
    const all = mapValues(v => {
        if (!(v instanceof Array) || v[0] !== 'function') { return v }
        const own = each(v[1].body)
        return own === v[1].body ? v : ['function', { ...v[1], body: own }]
    })
    // A statement of the module under which the pass changes no function is the statement that it was: most are.
    /** @type {(part: Block) => Block} */
    const one = part => still(part) ? part : all(part)
    const statements = fast.statements.flatMap(s => one({ statements: [s], exit: ['yield', []] }).statements)
    const { exit } = one({ statements: [], exit: fast.exit })
    return each(exit === fast.exit && statements.every((s, k) => s === fast.statements[Number(k)]) ? fast : { statements, exit })
}
