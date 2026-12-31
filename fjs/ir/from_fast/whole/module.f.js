/**
 * Arrays and objects made whole: where a program builds an array of a known, small
 * number of items one push at a time, `Arrays.array_seal` of
 * `Arrays.array_push`es onto `Arrays.array_begin` of that number, this
 * pass asks for the array at once, `Arrays.array_of_k` of the items
 * ([containers](../../runtime/containers/module.f.js)). A push reads the
 * block's header, tests its capacity and writes its length back; the
 * array made whole writes the header once and stores each item.
 *
 * - **The same items in the same order.** The items are the arguments of
 *   the one call, which run left to right as the pushes ran them. The
 *   block is taken after the last item is made and not before the first,
 *   which no program sees.
 * - **Only an exact, known build.** The count of `array_begin` is a
 *   literal that equals the number of pushes, one of {@link wholes}, and
 *   the pushes are nested in one another with nothing between them. Any
 *   other build stays as it is: one with a spread, one in a loop, one
 *   whose builder a `let` names, an empty one and a longer one.
 *
 * - **An object the same way**, `Arrays.object_of_k` of each key and its
 *   value in place of `Arrays.object_seal` of `Arrays.object_push`es onto
 *   `Arrays.object_begin`, where each key is a string literal that differs
 *   from the others and starts with no digit: `object_push` looks each key
 *   up among those before it and puts an array index before the other
 *   keys, and neither changes such an object.
 *
 * The pass is linear in the module: it writes each term once.
 *
 * @module
 *
 * @import { Split } from '../../split/types.ts'
 * @import { Module, Term } from '../../types.ts'
 */

import { call } from '../../module.f.js'
import { wholes } from '../../runtime/containers/module.f.js'
import { done, settleSplit, splitMap } from '../../split/module.f.js'

/** The arguments of a call of `Arrays`' `name`, or `null`. @type {(t: Term, name: string) => readonly Term[] | null} */
const row = (t, name) => t[0] === 'call' && t[1] === 'Arrays' && t[2] === name ? t[3] : null

/**
 * The items that the builder `b` holds, most recent first, and `items`
 * after them, where it is pushes onto an `array_begin` of a literal that
 * counts them all, or `null`.
 *
 * @type {(b: Term, items: readonly Term[]) => readonly Term[] | null}
 */
const pushed = (b, items) => {
    const push = row(b, 'array_push')
    // no more items than the longest array made whole, so the walk of a long build stops at once
    if (push !== null) { return items.length === wholes.length ? null : pushed(push[0], [push[1], ...items]) }
    const begin = row(b, 'array_begin')
    if (begin === null) { return null }
    const [count] = begin
    return count[0] === 'lit' && count[2] === BigInt(items.length) ? items : null
}

/** The items of an array that `t` builds push by push, of a number that {@link wholes} holds, or `null`. @type {(t: Term) => readonly Term[] | null} */
const built = t => {
    const sealed = row(t, 'array_seal')
    const items = sealed === null ? null : pushed(sealed[0], [])
    return items !== null && wholes.some(k => k === items.length) ? items : null
}

/**
 * The keys and values that the builder `b` of an object holds, each key
 * before its value, most recent first, and `parts` after them, where it is
 * pushes onto an `object_begin` of a literal that counts them all, and each
 * key is a string literal that `object_push` would put last: one that
 * starts with no digit, as an array index does, and that no other
 * property has. Otherwise `null`.
 *
 * @type {(b: Term, parts: readonly Term[], keys: readonly string[]) => readonly Term[] | null}
 */
const put = (b, parts, keys) => {
    const push = row(b, 'object_push')
    if (push !== null) {
        const [rest, key, value] = push
        if (keys.length === wholes.length || key[0] !== 'lit' || typeof key[2] !== 'string') { return null }
        const text = key[2]
        const first = text.charCodeAt(0)
        // an empty key has no first unit, which is no digit
        return (first >= 0x30 && first <= 0x39) || keys.includes(text) ? null : put(rest, [key, value, ...parts], [text, ...keys])
    }
    const begin = row(b, 'object_begin')
    if (begin === null) { return null }
    const [count] = begin
    return count[0] === 'lit' && count[2] === BigInt(keys.length) ? parts : null
}

/** The keys and values of an object that `t` builds push by push, of a number of properties that {@link wholes} holds, or `null`. @type {(t: Term) => readonly Term[] | null} */
const builtObject = t => {
    const sealed = row(t, 'object_seal')
    const parts = sealed === null ? null : put(sealed[0], [], [])
    return parts !== null && parts.length > 0 ? parts : null
}

/** A term with each such array and object made whole. @type {(t: Term) => Term} */
const term = t => {
    switch (t[0]) {
        case 'let': { return ['let', t[1], term(t[2]), term(t[3])] }
        case 'op': { return t[3] === undefined ? ['op', t[1], t[2].map(term)] : ['op', t[1], t[2].map(term), t[3]] }
        case 'call': {
            const items = built(t)
            if (items !== null) { return call('Arrays', `array_of_${items.length}`, items.map(term)) }
            const parts = builtObject(t)
            return parts === null ? ['call', t[1], t[2], t[3].map(term)] : call('Arrays', `object_of_${parts.length >> 1}`, parts.map(term))
        }
        case 'call_ref': { return ['call_ref', term(t[1]), t[2].map(term)] }
        case 'make': { return ['make', t[1].map(([k, v]) => /** @type {const} */ ([k, term(v)]))] }
        case 'field': { return ['field', term(t[1]), t[2]] }
        case 'variant': { return ['variant', t[1], t[2], term(t[3])] }
        case 'match': { return ['match', term(t[1]), t[2].map(([variants, binder, body]) => /** @type {const} */ ([variants, binder, term(body)]))] }
        case 'block': { return ['block', t[1], t[2], term(t[3])] }
        case 'loop': { return ['loop', t[1], t[2].map(([k, p, first]) => /** @type {const} */ ([k, p, term(first)])), term(t[3])] }
        case 'br': { return ['br', t[1], term(t[2])] }
        default: { return t }
    }
}

/** A function with each such array and object made whole. @type {(entry: Module['functions'][number]) => Module['functions'][number]} */
const wholeFunction = ([k, f]) => [k, { ...f, body: term(f.body) }]

/**
 * The module with each array of a known, small number of items and each
 * object of as many properties of known keys made whole, in its constants
 * and in its functions.
 *
 * @type {(m: Module) => Split<Module>}
 */
export const wholeSplit = m => splitMap(wholeFunction, m.functions, functions => done({
    ...m,
    ...(m.constants === undefined ? {} : { constants: m.constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: term(c.value) }])) }),
    functions,
}))

/** {@link wholeSplit}, one part after another. @type {(m: Module) => Module} */
export const whole = m => settleSplit(wholeSplit(m))
