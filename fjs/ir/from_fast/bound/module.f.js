/**
 * The lifted code and the frame of a helper or a static that a program
 * binds to L1's bodies, which [the lowering](../module.f.js) adds to the
 * module: the names of that code and of the constant that holds its one
 * function value, the frame of that value, and the code itself.
 *
 * @module
 *
 * @import { Fn, Interface, Signature, Term } from '../../types.ts'
 * @import { ArrayBuilder } from '../spread/module.f.js'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { any } from '../../l0/module.f.js'
import { call, codeOf, constant, eq, fn, get, if_, let_, lt, n } from '../../module.f.js'
import { asAny } from '../numbers/module.f.js'
import { boundStatics, helperBodies, helperLength } from '../bind/module.f.js'
import { builtOf, codeParams, fixing } from '../flow/module.f.js'

/** The lifted code of a helper that a program binds. @type {(id: string) => string} */
export const helperCodeOf = id => `#helper.${id}`

/** The module's constant that holds a bound helper's one function value. @type {(id: string) => string} */
export const helperValueOf = id => `#helper.${id}.value`

/**
 * How many parameters the code of a bound helper takes one by one, as a
 * closure's fixed code does (M4), so that a call makes no array of them, or
 * `null` where it takes them as one array: a variadic static, and each
 * helper of a module that makes no function of fixed code. `refMap`'s
 * `value` of `undefined` is no value, so its code does not ask whether one
 * was given.
 *
 * @type {(id: string, body: Signature, imports: readonly (readonly [string, Interface])[]) => number | null}
 */
export const helperArity = (id, body, imports) => {
    const count = id === 'refMap' ? 2 : id === 'slice' ? 3 : body.params.length
    return fixing(imports, count) && boundStatics.find(([k]) => k === id)?.[3] !== true ? count : null
}

/** The argument `j` of a lifted code of `p` parameters, fixed, or else the item of its `#args`, or `undefined` past its length, as a closure's code reads a parameter. @type {(p: number | null) => (j: bigint) => Term} */
const argOf = p => j => {
    if (p !== null) { return get(`#a${j}`) }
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
 * @type {(how: ArrayBuilder, p: number | null) => Fn}
 */
const refMapCode = (how, p) => {
    const arg = argOf(p)
    const code = codeOf(helperCodeOf('refMap'))
    const self = get('#self')
    return fn(codeParams(p), any,
        let_('#root', call('Functions', 'frame', [self, n(0n)]), root =>
            let_('#key', arg(0n), key =>
                let_('#value', arg(1n), v =>
                    let_('#old', call('self', 'l1.refMapRead', [root, key]), old =>
                        let_('#map', if_(eq(call('Any', 'kind', [v]), n(0n)), self,
                            let_('#trie', call('self', 'l1.refMapWrite', [root, key, v]), trie => p !== null
                                ? builtOf(p, code, n(2n))([trie])
                                : call('Functions', 'make_function', [code, how.seal(how.put(how.begin(n(1n)), trie), 'array'), n(2n), constant('Any', 'undefined')]))), map =>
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
 * `imports` are the module's, whose `Arrays` says whether the code takes its
 * arguments one by one ({@link helperArity}).
 *
 * @type {(id: string, body: Signature, how: ArrayBuilder, imports: readonly (readonly [string, Interface])[]) => Fn}
 */
export const helperCode = (id, body, how, imports) => {
    const p = helperArity(id, body, imports)
    if (id === 'refMap') { return refMapCode(how, p) }
    const arg = argOf(p)
    const bound = boundStatics.find(([k]) => k === id)
    // `sliceMethod` takes the receiver and exactly `start` and `end` as one
    // array, `undefined` where the call omitted one, as the helper
    // `(s, start, end) => s.slice(start, end)` calls the method; a variadic
    // static takes every argument as one array.
    const args = id === 'slice'
        ? [arg(0n), how.seal(how.put(how.put(how.begin(n(2n)), arg(1n)), arg(2n)), 'array')]
        : bound?.[3] === true ? [get('#args')]
        : body.params.map((_, j) => arg(BigInt(j)))
    const name = assertNotNullish(helperBodies(id)[0])
    return fn(codeParams(p), any, assertNotNullish(asAny(body.result, call('self', `l1.${name}`, args))))
}

/**
 * The one function value of a bound helper of the code `f` that
 * {@link helperCode} made: of {@link helperFrame}, built by `how`, or in
 * place where the code is fixed.
 *
 * @type {(id: string, f: Fn, how: ArrayBuilder) => Term}
 */
export const helperValue = (id, f, how) => {
    const code = codeOf(helperCodeOf(id))
    const length = n(helperLength(id))
    return f.params.some(([name]) => name === '#args')
        ? call('Functions', 'make_function', [code, helperFrame(id, how), length, constant('Any', 'undefined')])
        : builtOf(f.params.length - 1, code, length)(id === 'refMap' ? [constant('Any', 'undefined')] : [])
}
