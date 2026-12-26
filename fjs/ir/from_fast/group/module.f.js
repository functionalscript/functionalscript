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
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 * @import { _Closure, _Group } from '../types.ts'
 * @import { _Bucket, _Statics } from './private.ts'
 */

import { lengthOf } from '../../../js/ast/module.f.js'
import { stateScan } from '../../../types/list/module.f.js'
import { at, setReplace } from '../../../types/ordered_map/module.f.js'
import { empty as noRefs } from '../../../types/ref_map/module.f.js'
import { fromValues as stringSet, values as bindings } from '../../../types/string_set/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { call, codeOf, n } from '../../module.f.js'

/** The captures of `f` that are none of its peers: its part of its group's frame. @type {(f: FastFunction) => readonly Capture[]} */
export const own = f => {
    // Only a member of a group has peers.
    const peers = /** @type {readonly BindingId[]} */ (f.group)
    return f.captures.filter(({ binding }) => !peers.includes(binding))
}

/** The place of a member in its group: only a member of a group is asked. @type {(f: FastFunction) => number} */
const placeOf = f => /** @type {number} */ (f.target.member)

/** Where a member's part of its group's frame starts, and where the next one's does. @type {(f: FastFunction, offset: number) => readonly [number, number]} */
const offsetStep = (f, offset) => [offset, offset + own(f).length]

/** Where the part of each member of a group starts in the group's frame. */
const offsetsOf = stateScan(offsetStep)(0)

/**
 * The members of a group, in their order, each with its group: its place in
 * it, and where its part of the group's frame starts.
 *
 * @type {(members: readonly FastFunction[]) => readonly (readonly [FastFunction, _Group])[]}
 */
const placed = members => {
    const offsets = toArray(offsetsOf(members))
    return members.map((f, index) => [f, { members, index, offset: offsets[Number(index)] }])
}

/**
 * Each member of a group that a function defines, with its group: a
 * function of the module is none, since each member of a group of the
 * module is its own constant. `fns` are the functions of the program,
 * `tops` those of the module.
 *
 * @type {(fns: readonly FastFunction[], tops: readonly FastFunction[]) => readonly (readonly [FastFunction, _Group])[]}
 */
const groupsOf = (fns, tops) => {
    // The members of one group share its target's index, each of its own member.
    const all = fns.filter(f => f.group !== undefined && !tops.includes(f))
        .toSorted((a, b) => a.target.index === b.target.index ? placeOf(a) - placeOf(b) : a.target.index - b.target.index)
    const starts = all.flatMap((f, k) => k === 0 || all[Number(k - 1)].target.index !== f.target.index ? [k] : [])
    return starts.flatMap((start, k) => placed(all.slice(start, starts[Number(k + 1)])))
}

/**
 * The items of the frame of a group whose members are `closures`: the
 * captures of each, in the members' order. The address of member `k` is
 * the byte `k` of the frame's block, whose first 16 bytes hold no item, so
 * where the captures of a group of more than 16 do not reach its last
 * member, `undefined` items after them do.
 *
 * @type {(closures: readonly _Closure[]) => readonly Value[]}
 */
export const groupFrame = closures => {
    const captured = closures.flatMap(c => c.frame.map(({ value: v }) => v))
    const reached = closures.filter((_, k) => k >= 16 && k % 8 === 0)
    return [...captured, ...reached.slice(captured.length).map(() => undefined)]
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

/** Whether a function is one of `fs`, found as a reference is. @type {(fs: readonly FastFunction[]) => (f: FastFunction) => boolean} */
const among = fs => {
    const m = fs.reduce((/** @type {RefMap} */ m, f) => m(f, true)[1], noRefs)
    return f => m(f)[0] === true
}

/** Whether `f` is met for the first time, and the functions met with it. @type {(f: FastFunction, seen: RefMap) => readonly [boolean, RefMap]} */
const isFirst = (f, seen) => {
    const [old, next] = seen(f, true)
    return [old === undefined, next]
}

/** The static captures with one more, at the next place. @type {(statics: _Statics, x: readonly [BindingId, Value]) => _Statics} */
const withStatic = ([by, count], x) => {
    const name = String(x[0])
    const old = at(name)(by)
    /** @type {_Bucket} */
    const bucket = [old === null ? x[1] : old[0], { first: [count, x], tail: old === null ? null : old[1] }]
    return [setReplace(name)(bucket)(by), count + 1]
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
    const firsts = toArray(stateScan(isFirst)(noRefs)(all))
    const fns = all.filter((_, k) => firsts[Number(k)])
    const isTop = among(tops)
    const isShared = among(shared)
    // The static captures by their bindings, each with its place among all of them.
    /** @type {(done: _Statics, f: FastFunction) => _Statics} */
    const add = (done, f) => {
        const top = isTop(f)
        const found = f.captures.flatMap(({ binding, value: v }) => {
            if (top) { return [/** @type {const} */ ([binding, v])] }
            // the binding that the capture reads, or `false`, which is the key of none
            const m = at(`${v instanceof Array && v[0] === 'ref' && v[1]}`)(done[0])
            return m === null ? [] : [/** @type {const} */ ([binding, m[0]])]
        })
        return found.reduce(withStatic, done)
    }
    const [statics] = fns.reduce(add, /** @type {_Statics} */ ([null, 0]))
    const groups = groupsOf(fns, tops).reduce((/** @type {RefMap} */ m, [g, group]) => m(g, group)[1], noRefs)
    return fns.map((f, k) => {
        const group = /** @type {_Group | undefined} */ (groups(f)[0])
        // each binding once, though two captures of the function may be of one
        const names = toArray(bindings(stringSet(f.captures.map(({ binding }) => String(binding)))))
        const mine = names.flatMap(name => toArray(at(name)(statics)?.[1] ?? null)).toSorted(([a], [b]) => a - b)
        return /** @type {const} */ ([f, {
            code: `#f${k}`,
            shared: isShared(f) ? `#v${k}` : null,
            statics: mine.map(([, x]) => x),
            // a member of a group that a function defines reads its peers from its group, not its frame
            frame: (group === undefined ? f.captures : own(f)).filter(({ binding }) => at(String(binding))(statics) === null),
            ...(group === undefined ? {} : { group }),
        }])
    })
}
