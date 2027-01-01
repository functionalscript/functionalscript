/**
 * The functions of a program that its exports reach, where a task of
 * [the lowering](../module.f.js) answered each: the rounds of the lowering's
 * `whole`, which ask the same of names, here of the numbers of the tasks.
 * The order of the answer is the order of those rounds, so the module that
 * the lowering makes of it is the same.
 *
 * A number is of a task: an export before `exported`, then up to `direct`
 * a function of the IR that a round takes once something reached calls it,
 * then up to `count` the code of a closure, and from `count` on a constant,
 * the first of `constants` at `count`. A number past the constants is of a
 * name that the rounds only ask whether it is used.
 *
 * A round reads what the one before it reached: each function's uses, in
 * the order of the functions, and those of the constants that they read.
 * The functions of the IR that are used and not yet called are called; the
 * closures are those that the uses reach, themselves or through the code
 * of others, in the order that they are reached. The rounds end where one
 * calls nothing and reaches no more closures.
 *
 * Each round reads all that is reached again, not only what is new: a
 * closure stands where the functions that are called by then first use it,
 * so one more function that is called moves the closures of the round
 * before. A walk of what is new alone reaches the same functions in another
 * order, and the module of the rounds by names would not be this one.
 *
 * @module
 *
 * @import { List } from '../../../types/list/types.ts'
 * @import { _Bounds, _Met, _Numbered, _Reached, _Round } from './types.ts'
 */

import { toArray } from '../../../types/list/alt/module.f.js'
import { at, empty, set } from '../../../types/index_map/module.f.js'

/** `met` with `x`. @type {(met: _Met, x: number) => _Met} */
const noted = (met, x) => at(x, met) === null ? set(x, true, met) : met

/** `met` with each of `xs`. @type {(met: _Met, xs: readonly number[]) => _Met} */
const notedAll = (met, xs) => {
    let m = met
    for (const x of xs) { m = noted(m, x) }
    return m
}

/**
 * What the rounds reach of `facts`, the answer of each task that has one,
 * or `null` where they reach a function that no task answered: the caller
 * then lowers what is missing, by names. The constants `staying` are kept
 * though nothing reads them.
 *
 * @type {(facts: readonly (_Numbered | null)[], constants: readonly _Numbered[], staying: readonly number[], bounds: _Bounds) => _Reached | null}
 */
export const reachedBy = (facts, constants, staying, [exported, direct, count]) => {
    const always = notedAll(empty, staying)
    /** @type {(id: number) => _Numbered} */
    const factOf = id => /** @type {_Numbered} */ (facts[Number(id)])
    /**
     * The constants that the functions `ids` read, with `more` and those
     * that stay, themselves or through a constant after it, each by its
     * place, in their order.
     *
     * @type {(ids: readonly number[], more: readonly number[]) => readonly number[]}
     */
    const keptOf = (ids, more) => {
        let needed = notedAll(always, more)
        for (const id of ids) { needed = notedAll(needed, factOf(id).reads) }
        /** @type {List<number>} */
        let kept = null
        for (let c = constants.length - 1; c >= 0; c = c - 1) {
            if (at(count + c, needed) !== null) {
                kept = { first: c, tail: kept }
                needed = notedAll(needed, constants[Number(c)].reads)
            }
        }
        return toArray(kept)
    }
    /**
     * `state` after the uses `xs`: what was met, and the closures among
     * them, each once, the last that was first met first.
     *
     * @type {(state: readonly [_Met, List<number>], xs: readonly number[]) => readonly [_Met, List<number>]}
     */
    const used = ([met, closures], xs) => {
        let m = met
        let found = closures
        for (const x of xs) {
            if (at(x, m) === null) {
                m = set(x, true, m)
                if (x >= direct && x < count) { found = { first: x, tail: found } }
            }
        }
        return [m, found]
    }
    /** What the functions `ids` and the constants that they read use. @type {(ids: readonly number[]) => readonly [_Met, List<number>]} */
    const usedBy = ids => {
        /** @type {readonly [_Met, List<number>]} */
        const none = [empty, null]
        const first = ids.reduce((state, id) => used(state, factOf(id).uses), none)
        return keptOf(ids, []).reduce((state, c) => used(state, constants[Number(c)].uses), first)
    }
    /**
     * The closures that `todo` reaches, themselves or through the code of
     * others, in the order that they are reached, or `null` where one has
     * no answer.
     *
     * @type {(todo: readonly number[]) => readonly number[] | null}
     */
    const closed = todo => {
        /** @type {_Met} */
        let seen = empty
        /** @type {List<number>} */
        let made = null
        let lost = false
        let names = todo
        while (names.length > 0 && !lost) {
            /** @type {List<number>} */
            let following = null
            for (const id of names) {
                if (at(id, seen) === null && !lost) {
                    seen = set(id, true, seen)
                    const fact = facts[Number(id)]
                    if (fact === null) {
                        lost = true
                    } else {
                        made = { first: id, tail: made }
                        for (const x of fact.uses) {
                            if (x >= direct && x < count) { following = { first: x, tail: following } }
                        }
                    }
                }
            }
            names = toArray(following).toReversed()
        }
        return lost ? null : toArray(made).toReversed()
    }
    const roots = facts.slice(0, exported).map((_, k) => k)
    const callable = facts.slice(exported, direct).map((_, k) => exported + k)
    /** The round after `r`, or `null` where it reaches a function with no answer. @type {(r: _Round) => _Round | null} */
    const next = ({ called, made, before }) => {
        const [met, found] = usedBy([...roots, ...called, ...made])
        const wanted = callable.filter(id => at(id, met) !== null && at(id, before) === null)
        if (wanted.some(id => facts[Number(id)] === null)) { return null }
        const closures = closed(toArray(found).toReversed())
        return closures === null ? null : {
            called: [...called, ...wanted],
            made: closures,
            before: notedAll(before, wanted),
            growing: closures.length > made.length || wanted.length > 0,
        }
    }
    if (roots.some(id => facts[Number(id)] === null)) { return null }
    /** @type {_Round | null} */
    let round = { called: [], made: [], before: empty, growing: true }
    while (round !== null && round.growing) { round = next(round) }
    if (round === null) { return null }
    const { called, made } = round
    const reached = [...roots, ...called, ...made]
    const [met] = usedBy(reached)
    return {
        called,
        made,
        uses: id => at(id, met) !== null,
        kept: more => keptOf(reached, more),
    }
}
