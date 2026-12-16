/**
 * Groups of functions that a function defines, which call each other
 * (B2 of [#4631](../../../../doc/sasha-gil/ir/callable-representation.md)):
 * a program makes each member as a function of the IR heap of its own
 * block, `Functions.make_member`, whose frame is one array that every
 * member of the group shares, the captures of each member that are none of
 * its peers, in the members' order. A member reads its peers from that
 * array, with no cycle among blocks, and `same` takes two blocks of one
 * member of one group as one function.
 *
 * @module
 *
 * @import { BindingId, Capture, Function as FastFunction, Value } from '../../../js/ast/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _Closure, _Group } from '../types.ts'
 */

import { lengthOf } from '../../../js/ast/module.f.js'
import { call, codeOf, n } from '../../module.f.js'

/** The captures of `f` that are none of its peers: its part of its group's frame. @type {(f: FastFunction) => readonly Capture[]} */
export const own = f => {
    // Only a member of a group has peers.
    const peers = /** @type {readonly BindingId[]} */ (f.group)
    return f.captures.filter(({ binding }) => !peers.includes(binding))
}

/**
 * The group that a function defines, of which `f` is a member, or
 * `undefined` where it is none: a function of the module is none, since
 * each member of a group of the module is its own constant. `fns` are the
 * functions of the program, `tops` those of the module.
 *
 * @type {(fns: readonly FastFunction[], tops: readonly FastFunction[], f: FastFunction) => _Group | undefined}
 */
export const groupOf = (fns, tops, f) => {
    const g = f.group
    if (g === undefined || tops.includes(f)) { return undefined }
    // The members of one group share its target's index, each of its own member.
    const all = g.flatMap((_, k) => fns.filter(x => x.target.index === f.target.index && x.target.member === k))
    const index = all.indexOf(f)
    return { members: all, index, offset: all.slice(0, index).reduce((k, x) => k + own(x).length, 0) }
}

/**
 * A new function of member `k` of the group of `members`, of the code
 * `code` and the group's frame `frame`, an array of the IR heap that the
 * call owns.
 *
 * @type {(members: readonly FastFunction[], k: number, code: string, frame: Term) => Term}
 */
export const member = (members, k, code, frame) =>
    call('Functions', 'make_member', [codeOf(code), frame, n(BigInt(k)), n(BigInt(lengthOf(members[Number(k)])))])

// closures

/**
 * Every function of FAST inside a part of normalized FAST, an outer one
 * before those that it defines.
 *
 * @type {(x: unknown) => readonly FastFunction[]}
 */
export const functionsIn = x => {
    if (x instanceof Array) { return x.flatMap(functionsIn) }
    if (typeof x !== 'object' || x === null) { return [] }
    if ('captures' in x && 'body' in x && 'target' in x) {
        const f = /** @type {FastFunction} */ (x)
        return [f, ...functionsIn(f.captures), ...functionsIn(f.body)]
    }
    return Object.values(x).flatMap(functionsIn)
}

/**
 * The closures of a program
 * ([slice 11b](../todo/slices.md#decisions-for-slice-11-2026-11-20)):
 * each function of FAST in its text, once, with the name of its lifted
 * code, `#f` and its place among them, and its captures, split. A capture
 * of a function of the module reads a value of the module, which its
 * lifted code reads once the module's constants are made. A capture of a
 * function inside one reads what the capture that it reads reads, where
 * that one reads a value of the module; any other capture reads a value of
 * the function around it, so it is an item of the frame. A function of the module in `shared` has a constant
 * of the module, `#v` and its place, that holds its one value. A member of a group that a function defines
 * reads its peers from its group, and its frame is its part of the group's.
 *
 * @type {(tops: readonly FastFunction[], shared: readonly FastFunction[], root: unknown) => readonly (readonly [FastFunction, _Closure])[]}
 */
export const closuresOf = (tops, shared, root) => {
    const all = functionsIn(root)
    const fns = all.filter((f, k) => all.indexOf(f) === k)
    /** @type {(done: readonly (readonly [BindingId, Value])[], f: FastFunction) => readonly (readonly [BindingId, Value])[]} */
    const add = (done, f) => [...done, ...f.captures.flatMap(({ binding, value: v }) => {
        if (tops.includes(f)) { return [/** @type {const} */ ([binding, v])] }
        const m = done.find(([b]) => v instanceof Array && v[0] === 'ref' && b === v[1])
        return m === undefined ? [] : [/** @type {const} */ ([binding, m[1]])]
    })]
    const statics = fns.reduce(add, [])
    return fns.map((f, k) => {
        const group = groupOf(fns, tops, f)
        return /** @type {const} */ ([f, {
            code: `#f${k}`,
            shared: shared.includes(f) ? `#v${k}` : null,
            statics: statics.filter(([b]) => f.captures.some(({ binding }) => binding === b)),
            // a member of a group that a function defines reads its peers from its group, not its frame
            frame: (group === undefined ? f.captures : own(f)).filter(({ binding }) => !statics.some(([b]) => b === binding)),
            ...(group === undefined ? {} : { group }),
        }])
    })
}
