/**
 * Function literals that are called where they are made: which ones the
 * lowering inlines at their one call, so that no closure is built for them.
 *
 * @module
 *
 * @import { BindingId, Block, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 */

import { children } from '../../../js/ast/control/module.f.js'
import { at, fromEntries, setReplace } from '../../../types/ordered_map/module.f.js'
import { unwrapped } from '../flow/module.f.js'
import { isSpread } from '../scope/module.f.js'

/** How a region reads a binding: nowhere, once as the callee of a call with no spread, or in any other way. @typedef {'none' | 'called' | 'other'} _Reads */

/** The key of a binding. @type {(b: BindingId) => string} */
const key = b => String(b)

/** `seen` after one more read of a binding, where it follows that binding. @type {(seen: OrderedMap<_Reads>, b: BindingId, how: _Reads) => OrderedMap<_Reads>} */
const read = (seen, b, how) => {
    const before = at(key(b))(seen)
    return before === null || before === 'other' ? seen : setReplace(key(b))(before === 'none' ? how : 'other')(seen)
}

/**
 * How a node reads the bindings that `seen` follows, after what `seen`
 * already holds: one walk of the node for all of them, over its `children`,
 * so the items of a list are never taken for a node. A function's body
 * reads no binding of the function around it: its captures do, and a
 * capture that names a followed binding reads it as the body reads the
 * capture. A call in a loop is one call: the body stands there once.
 *
 * @type {(seen: OrderedMap<_Reads>, node: Value | Block) => OrderedMap<_Reads>}
 */
const reads = (seen, node) => {
    if (typeof node !== 'object' || node === null) { return seen }
    if (!(node instanceof Array)) {
        const { statements, exit } = node
        return children(node).reduce(reads, seen)
    }
    if (node[0] === 'ref') { return read(seen, node[1], 'other') }
    if (node[0] === 'function') {
        const g = node[1]
        return g.captures.reduce((r, { binding, value: v }) => {
            if (!(v instanceof Array) || v[0] !== 'ref' || at(key(v[1]))(r) === null) { return reads(r, v) }
            const how = at(key(binding))(reads(fromEntries([[key(binding), /** @type {_Reads} */ ('none')]]), g.body))
            return how === null || how === 'none' ? r : read(r, v[1], how)
        }, seen)
    }
    if (node[0] !== '()') { return children(node).reduce(reads, seen) }
    const [, callee, items] = node
    if (!(callee instanceof Array) || callee[0] !== 'ref' || items.some(isSpread)) { return children(node).reduce(reads, seen) }
    const [, ...given] = children(node)
    return given.reduce(reads, read(seen, callee[1], 'called'))
}

/** Whether a function neither calls itself nor belongs to a group, so that a copy of its body ends. @type {(f: FastFunction) => boolean} */
const alone = f => f.self === null && f.group === undefined

/** The function literal that a value is, where a copy of its body ends. @type {(v: Value | undefined) => FastFunction | null} */
const literal = v => v instanceof Array && v[0] === 'function' && alone(v[1]) ? v[1] : null

/**
 * For each parameter of a function, the function literal that a call gives
 * it, where the function reads that parameter once, as the callee of a
 * call, in a loop or outside one, itself or through a capture of a function
 * literal; `null` for any other. A closure for it would be built, called
 * there and dropped.
 *
 * @type {(f: FastFunction, vs: readonly Value[]) => readonly (FastFunction | null)[]}
 */
export const calledOnce = ({ parameters, body }, vs) => {
    const given = parameters.map((b, j) => /** @type {const} */ ([b, literal(vs[Number(j)])]))
    const followed = given.flatMap(([b, g]) => g === null ? [] : [/** @type {const} */ ([key(b), /** @type {_Reads} */ ('none')])])
    if (followed.length === 0) { return parameters.map(() => null) }
    const seen = reads(fromEntries(followed), body)
    return given.map(([b, g]) => at(key(b))(seen) === 'called' ? g : null)
}

/**
 * The function literal that a function answers with, and the statements
 * before it, where they only define bindings, so that nothing leaves the
 * body before its end; `null` for any other, and for one that calls itself.
 *
 * @type {(f: FastFunction) => readonly [statements: readonly Statement[], answer: FastFunction] | null}
 */
export const answered = ({ self, body: { statements, exit } }) => {
    if (self !== null || exit[0] !== 'return') { return null }
    const [around, v] = unwrapped(exit[2])
    const all = [...statements, ...around]
    return v instanceof Array && v[0] === 'function' && alone(v[1]) && all.every(s => s[0] === 'define') ? [all, v[1]] : null
}
