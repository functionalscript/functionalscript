/**
 * The budget rounds: how a build bounds the size of each function that an
 * emitter makes, which every driver of the
 * [pass pipeline](../module.f.js) decides here, so that no two halve a
 * limit or keep a function in two ways.
 *
 * Inlining is bounded: a call of a helper whose inlined body has more
 * nodes than the caller's limit stays a call. Every function starts at one
 * limit. A round lowers the program, runs the chain and emits; where a
 * function's output passes the budget, the next round lowers that function
 * again, alone, with half its limit, and keeps the others as they were
 * made. A function that passes the budget at the limit 0, or that the
 * lowering did not make, has nothing more to outline, and the build
 * refuses it by its name.
 *
 * A driver holds a {@link Round}, gives the lowering what
 * {@link loweringOf} says, and asks {@link verdict} what follows. What a
 * driver says and writes between the rounds is its own.
 *
 * @module
 *
 * @import { Fn } from '../../types.ts'
 * @import { Round, Sized, Verdict } from './types.ts'
 */

import { empty, fromEntries, mapGet, mapHas, mapSet } from '../../../types/map/module.f.js'

/** The first round, which lowers everything. @type {Round} */
export const firstRound = { limits: empty, made: empty, again: empty }

/** An export's body is in its bracket, which the Heap's enter and leave wrap. */
const bracket = /** @type {const} */ ('bracket.body.')

/** The function that the lowering made of which `name` is the linked one. @type {(name: string) => string} */
export const madeName = name => name.startsWith(bracket) ? name.slice(bracket.length) : name

/** The inline limit of a function in a round, which starts at `inlineLimit`. @type {(inlineLimit: number, round: Round) => (name: string) => number} */
export const limitIn = (inlineLimit, { limits }) => name => mapGet(limits, name) ?? inlineLimit

/**
 * What the lowering takes for a round: each function's inline limit, and
 * the function that a round before made, to keep, or `undefined` for one
 * to lower again.
 *
 * @type {(inlineLimit: number, round: Round) => { readonly inlineLimit: (name: string) => number, readonly reuse: (name: string) => Fn | undefined }}
 */
export const loweringOf = (inlineLimit, round) => ({
    inlineLimit: limitIn(inlineLimit, round),
    reuse: name => mapHas(round.again, name) ? undefined : mapGet(round.made, name),
})

/**
 * What follows a round: `news` are the functions that its lowering made,
 * and `sizes` the size of each function that the emitter made, by its
 * linked name, of which none may pass `budget`.
 *
 * @type {(inlineLimit: number, budget: number, round: Round, news: readonly (readonly [string, Fn])[], sizes: readonly Sized[]) => Verdict}
 */
export const verdict = (inlineLimit, budget, round, news, sizes) => {
    const over = sizes.flatMap(([name, n]) => n > budget ? [/** @type {const} */ ([madeName(name), n])] : [])
    if (over.length === 0) { return ['done'] }
    const limitOf = limitIn(inlineLimit, round)
    const all = news.reduce((made, [name, f]) => mapSet(made, name, f), round.made)
    const stuck = over.find(([name]) => !mapHas(all, name) || limitOf(name) === 0)
    if (stuck !== undefined) {
        const [name] = stuck
        return ['stuck', name]
    }
    return ['again', over, {
        limits: over.reduce((limits, [name]) => mapSet(limits, name, Math.floor(limitOf(name) / 2)), round.limits),
        made: all,
        again: fromEntries(over.map(([name]) => /** @type {const} */ ([name, true]))),
    }]
}
