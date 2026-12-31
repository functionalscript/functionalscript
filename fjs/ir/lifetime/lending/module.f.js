/**
 * Which parameters of a function's loops borrow their values, for the
 * [lifetime pass](../module.f.js): a loop that walks down a tree reads each
 * node of it, and need not own one.
 *
 * A parameter of a counted type borrows where its first value is a borrow
 * and each next value is one that leans on no owned local but those that
 * the first value leans on, which is what the
 * [check of the owned stage](../../check/owned/module.f.js) asks of it.
 * Such a next value is read from the parameter itself, from another
 * borrow, or from nothing that a drop ends, as a constant is. Any other
 * parameter owns its value, as it always may.
 *
 * Whether one parameter may borrow turns on others, as a loop in a loop
 * starts from the outer one's parameter. So each is taken as a borrow until
 * a value of it says otherwise, and the function is walked again then. Two
 * loops side by side may name a parameter alike, as copies of one body do:
 * it borrows in both or in neither. A walk costs the size of the function,
 * and there are at most {@link rounds} of them: a function that is not
 * settled by then has no loop that borrows.
 *
 * What a borrow leans on is told only where it is at most {@link most}
 * owned locals: of any other value the choice is to own it. A choice that
 * is wrong is the check's to refuse, never a leak.
 *
 * @module
 *
 * @import { View } from '../../view/types.ts'
 * @import { Names } from '../../names/types.ts'
 * @import { LoopParamOf, Typed, TypedArm } from '../../types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { _Found, _Scope, _Taken, _Walk } from './private.ts'
 */

import { assert } from '../../../asserts/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { at, empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { inside } from '../../module.f.js'
import { add, either, has, list, none, of } from '../../names/module.f.js'
import { holds, isCounted, signatureOf } from '../../view/module.f.js'

/** How many owned locals a borrow that a loop may take leans on, at most. @type {number} */
const most = 4

/** How many times a function is walked, at most. @type {number} */
const rounds = 8

/** The names of two sets, or `null` where either is `null` or they are more than {@link most}. @type {(a: Names | null, b: Names | null) => Names | null} */
const joined = (a, b) => {
    if (a === null || b === null) { return null }
    const r = either(a, b)
    return r.size > most ? null : r
}

/** A scope with a borrow more, where what it leans on is told. @type {(scope: _Scope, x: string, roots: Names | null) => _Scope} */
const lending = (scope, x, roots) => roots === null ? scope : { ...scope, lent: setReplace(x)(roots)(scope.lent) }

/**
 * What a value leans on where a call or a `match` reads it, `roots` being
 * what it leans on as a borrow: a local that is owned is itself what is
 * leant on, and a value that holds no counted one leans on nothing.
 *
 * @type {(view: View, e: Typed, roots: Names | null) => Names | null}
 */
const readRoots = (view, [type, t], roots) => !holds(view, type) ? none : roots ?? (t[0] === 'get' ? of([t[1]]) : null)

/**
 * Some terms walked in their order, and what the values of all lean on
 * where a call reads them.
 *
 * @type {(rec: _Walk, view: View, scope: _Scope, found: _Found, xs: readonly Typed[]) => readonly [_Found, Names | null]}
 */
const each = (rec, view, scope, found, xs) => xs.reduce(
    /** @type {(r: readonly [_Found, Names | null], x: Typed) => readonly [_Found, Names | null]} */
    ([f, all], x) => {
        const [f1, roots] = rec(view, scope, f, x)
        return [f1, joined(all, readRoots(view, x, roots))]
    },
    [found, none])

/** @type {_Walk} */
const walk = (view, scope, found, [type, t]) => {
    const isBorrow = isCounted(view, type)
    switch (t[0]) {
        case 'get': { return [found, isBorrow ? at(t[1])(scope.lent) : null] }
        case 'constant': case 'lit': { return [found, isBorrow ? none : null] }
        case 'call': {
            const [f, roots] = each(walk, view, scope, found, t[3])
            return [f, isBorrow && signatureOf(view, t[1], t[2]).lends === true ? roots : null]
        }
        case 'let': {
            const [, x, e, body] = t
            const [f, roots] = walk(view, scope, found, e)
            const [f1, r] = walk(view, lending(scope, x, roots), f, body)
            // a local that owns its value is dropped after the body, so the body's value is a copy
            return [f1, roots !== null || !holds(view, e[0]) ? r : null]
        }
        case 'match': {
            const [, operand, arms] = t
            const [f, roots] = walk(view, scope, found, operand)
            const lender = readRoots(view, operand, roots)
            // an arm that does not complete, or whose value is of no counted type, gives no borrow
            const [f1, all, gives] = arms.reduce(
                /** @type {(r: readonly [_Found, Names | null, boolean], arm: TypedArm) => readonly [_Found, Names | null, boolean]} */
                ([g, all, gives], [, binder, body]) => {
                    const [g1, r] = walk(view, binder === null ? scope : lending(scope, binder, lender), g, body)
                    return isCounted(view, body[0]) ? [g1, joined(all, r), true] : [g1, all, gives]
                },
                [f, none, false])
            return [f1, gives ? all : null]
        }
        case 'loop': {
            const [, label, params, body] = t
            // the parameters whose first values are borrows, each with what it leans on
            const [f, taken] = params.reduce(
                /** @type {(r: readonly [_Found, List<_Taken>], p: LoopParamOf<Typed>) => readonly [_Found, List<_Taken>]} */
                ([g, ks], [k, type, first]) => {
                    const [g1, roots] = walk(view, scope, g, first)
                    if (roots !== null && !has(g1.own, k)) { return [g1, { first: [k, roots], tail: ks }] }
                    return [isCounted(view, type) ? { ...g1, own: add(g1.own, k) } : g1, ks]
                },
                [found, null])
            const borrowed = toArray(taken)
            const inner = borrowed.reduce((r, [k, roots]) => lending(r, k, roots), { ...scope, loops: add(scope.loops, label) })
            return [walk(view, inner, { ...f, lent: borrowed.reduce((r, [k]) => add(r, k), f.lent) }, body)[0], null]
        }
        case 'br': {
            const [, label, value] = t
            const [, next] = value
            if (!has(scope.loops, label)) { return [walk(view, scope, found, value)[0], null] }
            // the checker writes a repeat as a `make` of the loop's parameters
            assert(next[0] === 'make')
            return [next[1].reduce(
                /** @type {(r: _Found, field: readonly [string, Typed]) => _Found} */
                (r, [k, x]) => {
                    const [f, leant] = walk(view, scope, r, x)
                    const roots = at(k)(scope.lent)
                    // a parameter that owns, and a next value that holds nothing counted, which either may take
                    if (roots === null || !holds(view, x[0])) { return f }
                    return leant !== null && list(leant).every(z => has(roots, z)) ? f : { ...f, own: add(f.own, k) }
                },
                found), null]
        }
        default: { return [each(walk, view, scope, found, inside(t))[0], null] }
    }
}

/** What is settled of a function from the parameters that the walk before found to own, with `left` walks left. @type {(view: View, scope: _Scope, own: Names, body: Typed, left: number) => Names} */
const settled = (view, scope, own, body, left) => {
    if (left === 0) { return none }
    const [found] = walk(view, scope, { own, lent: none }, body)
    return list(found.lent).some(k => has(found.own, k)) ? settled(view, scope, found.own, body, left - 1) : found.lent
}

/**
 * The parameters of a function's loops that borrow their values, by their
 * names: `borrows` are the function's own parameters that borrow a counted
 * value, which lean on nothing that the function drops.
 *
 * @type {(view: View, borrows: readonly string[], body: Typed) => Names}
 */
export const lentLoops = (view, borrows, body) =>
    settled(view, { lent: borrows.reduce((r, k) => setReplace(k)(none)(r), /** @type {_Scope['lent']} */ (empty)), loops: none }, none, body, rounds)
