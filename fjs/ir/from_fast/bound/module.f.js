/**
 * The lifted code and the frame of a helper or a static that a program
 * binds to L1's bodies, which [the lowering](../module.f.js) adds to the
 * module: the names of that code and of the constant that holds its one
 * function value, the frame of that value, and the code itself.
 *
 * @module
 *
 * @import { Fn, Signature, Term } from '../../types.ts'
 * @import { ArrayBuilder } from '../spread/module.f.js'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { any, array, func } from '../../l0/module.f.js'
import { call, codeOf, constant, eq, fn, get, if_, let_, lt, n } from '../../module.f.js'
import { asAny } from '../numbers/module.f.js'
import { boundStatics, helperBodies } from '../bind/module.f.js'

/** The lifted code of a helper that a program binds. @type {(id: string) => string} */
export const helperCodeOf = id => `#helper.${id}`

/** The module's constant that holds a bound helper's one function value. @type {(id: string) => string} */
export const helperValueOf = id => `#helper.${id}.value`

/** The item `j` of a lifted code's `#args`, or `undefined` past its length, as a closure's code reads a parameter. @type {(j: bigint) => Term} */
const argOf = j => {
    const args = get('#args')
    return if_(lt(n(j), call('Containers', 'length', [args])), call('Containers', 'item', [args, n(j)]), constant('Any', 'undefined'))
}

/**
 * The frame of a bound helper's one value: `refMap`'s, the empty map, holds
 * its trie, `undefined`; the others' is empty.
 *
 * @type {(id: string, how: ArrayBuilder) => Term}
 */
export const helperFrame = (id, how) => how.seal(id === 'refMap' ? how.put(how.begin(n(1n)), constant('Any', 'undefined')) : how.begin(n(0n)), 'array')

/**
 * The lifted code of a reference map, `refMap`'s value and each map that a
 * call of one makes: a function value whose frame holds the map's trie,
 * whose call reads the key's value with L1's `refMapRead`, and answers it
 * with the map itself where the value is `undefined`, or else with a new
 * map, of this code and the trie that L1's `refMapWrite` makes, which
 * throws for a key that is no reference. Both are made before the answer's
 * builder begins, so nothing between its `begin_array` and `seal` traps or
 * throws. A map's frame holds its trie, which holds its keys, so a key's
 * address is no other key's while the map lives (Sasha, 2026-12-15).
 *
 * @type {(how: ArrayBuilder) => Fn}
 */
const refMapCode = how => {
    const self = get('#self')
    return fn([['#self', func], ['#args', array]], any,
        let_('#root', call('Functions', 'frame', [self, n(0n)]), root =>
            let_('#key', argOf(0n), key =>
                let_('#value', argOf(1n), v =>
                    let_('#old', call('self', 'l1.refMapRead', [root, key]), old =>
                        let_('#map', if_(eq(call('Any', 'kind', [v]), n(0n)), self,
                            call('Functions', 'make_function', [
                                codeOf(helperCodeOf('refMap')),
                                how.seal(how.put(how.begin(n(1n)), call('self', 'l1.refMapWrite', [root, key, v])), 'array'),
                                n(2n),
                                constant('Any', 'undefined'),
                            ])), map =>
                            how.seal(how.put(how.put(how.begin(n(2n)), old), map), 'array')))))))
}

/**
 * The lifted code of a helper or a static that a program binds to L1's
 * function `body` of `params`: each parameter an item of `#args`,
 * `undefined` past its length, as a closure's code reads them, `#args`
 * itself for a variadic static, or the receiver and exactly `start` and
 * `end` as an array for `slice`, and L1's answer, boxed as `any`; `refMap`'s
 * is {@link refMapCode}. The L1 body is the first of {@link helperBodies}.
 *
 * @type {(id: string, body: Signature, how: ArrayBuilder) => Fn}
 */
export const helperCode = (id, body, how) => {
    if (id === 'refMap') { return refMapCode(how) }
    const bound = boundStatics.find(([k]) => k === id)
    // `sliceMethod` takes the receiver and exactly `start` and `end` as one
    // array, `undefined` where the call omitted one, as the helper
    // `(s, start, end) => s.slice(start, end)` calls the method; a variadic
    // static takes every argument as one array.
    const args = id === 'slice'
        ? [argOf(0n), how.seal(how.put(how.put(how.begin(n(2n)), argOf(1n)), argOf(2n)), 'array')]
        : bound?.[3] === true ? [get('#args')]
        : body.params.map((_, j) => argOf(BigInt(j)))
    const name = assertNotNullish(helperBodies(id)[0])
    return fn([['#self', func], ['#args', array]], any, assertNotNullish(asAny(body.result, call('self', `l1.${name}`, args))))
}
