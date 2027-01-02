/**
 * Proofs of the arrays and objects made whole.
 *
 * @import { Module, Term } from '../../types.ts'
 */

import { assert } from '../../../asserts/module.f.js'
import { any, array, string } from '../../l0/module.f.js'
import {
    add, block, bool, br, call, call_ref, codeOf, constant, equal, f64, f64c, field, fn, get, if_, let_, lit, loop, lt, make, match, n, next, trap, trunc_sat, u,
    variant,
} from '../../module.f.js'
import { iface, wholes } from '../../runtime/containers/module.f.js'
import { whole } from './module.f.js'

/** An item: `Any.undefined`, or the local `x`. */
const none = constant('Any', 'undefined')
const x = get('x')

/** An array built push by push, of the count `k`. @type {(k: Term, items: readonly Term[]) => Term} */
const pushes = (k, items) => call('Arrays', 'array_seal', [items.reduce((b, v) => call('Arrays', 'array_push', [b, v]), call('Arrays', 'array_begin', [k]))])

/** An array of `items`, built push by push. @type {(items: readonly Term[]) => Term} */
const built = items => pushes(n(BigInt(items.length)), items)

/** An array of `items`, made whole. @type {(items: readonly Term[]) => Term} */
const made = items => call('Arrays', `array_of_${items.length}`, items)

/** A key: a string literal. @type {(text: string) => Term} */
const key = text => lit(string, text)

/** An object built push by push, of the count `k`. @type {(k: Term, properties: readonly (readonly [Term, Term])[]) => Term} */
const puts = (k, properties) => call('Arrays', 'object_seal', [properties.reduce((b, [name, v]) => call('Arrays', 'object_push', [b, name, v]), call('Arrays', 'object_begin', [k]))])

/** An object of `properties`, built push by push. @type {(properties: readonly (readonly [Term, Term])[]) => Term} */
const builtObject = properties => puts(n(BigInt(properties.length)), properties)

/** An object of `properties`, made whole. @type {(properties: readonly (readonly [Term, Term])[]) => Term} */
const madeObject = properties => call('Arrays', `object_of_${properties.length}`, properties.flat())

/** `k` properties, named `a`, `b` and so on in that order. @type {(k: number) => readonly (readonly [Term, Term])[]} */
const properties = k => ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(0, k).map((name, j) => /** @type {const} */ ([key(name), j === 1 ? x : none]))

/** A module of the function `f` of `body`, and the constant `c` of `value` where it has one. @type {(body: Term, value?: Term) => Module} */
const of = (body, value) => ({
    imports: [['Arrays', iface]],
    ...(value === undefined ? {} : { constants: [['c', { type: array, value }]] }),
    functions: [['f', fn([['x', any]], any, body)]],
    exports: [],
})

/** Whether the pass makes `before` into `after`, as a function's body and as a constant's value. @type {(before: Term, after: Term) => boolean} */
const makes = (before, after) => {
    const m = whole(of(before, before))
    return equal(m.functions[0][1].body, after) && equal((m.constants ?? [])[0][1].value, after) && whole(of(before)).constants === undefined
}

/** `k` items. @type {(k: number) => readonly Term[]} */
const items = k => wholes.slice(0, k).map(j => j === 1 ? x : none)

export const proof = {
    // Each length that the runtime makes whole, 1 to 8: the items in their order, as the arguments of the one call.
    lengths: () => {
        assert(wholes.every(k => makes(built(items(k)), made(items(k)))))
        assert(makes(built([x, none]), call('Arrays', 'array_of_2', [x, none])))
    },
    // An object of 1 to 4 properties of known keys: each key and its value in their order. An empty key is a key as
    // any other, and a value that builds an object or an array is made whole itself.
    objects: () => {
        assert(wholes.every(k => makes(builtObject(properties(k)), madeObject(properties(k)))))
        assert(makes(builtObject([[key(''), x]]), madeObject([[key(''), x]])))
        assert(makes(builtObject([[key('a'), builtObject([[key('b'), built([x])]])]]), madeObject([[key('a'), madeObject([[key('b'), made([x])]])]])))
        assert(makes(built([builtObject([[key('a'), x]])]), made([madeObject([[key('a'), x]])])))
    },
    // An object that `object_push` would not build so stays: one with a key twice, one with a key that starts with a
    // digit, one whose key is no literal, an empty one, one of five properties, one of another count, and one whose
    // builder is no `object_begin`. What it holds is made whole all the same.
    keptObjects: () => {
        /** @type {readonly (readonly [Term, Term])[]} */
        const nine = [...properties(8), /** @type {const} */ ([key('i'), none])]
        /** @type {readonly Term[]} */
        const stays = [
            builtObject([[key('a'), x], [key('a'), none]]),
            builtObject([[key('0'), x]]),
            builtObject([[key('9a'), x], [key('b'), none]]),
            builtObject([[get('k'), x]]),
            builtObject([]),
            builtObject(nine),
            puts(n(3n), properties(2)),
            puts(get('k'), properties(1)),
            call('Arrays', 'object_seal', [call('Arrays', 'object_push', [get('b'), key('a'), x])]),
            call('Arrays', 'object_seal', [get('b')]),
        ]
        assert(stays.every(t => makes(t, t)))
        assert(makes(builtObject([[get('k'), built([x])]]), builtObject([[get('k'), made([x])]])))
    },
    // An item that builds an array is made whole itself, and so is an array inside any other term.
    nested: () => {
        assert(makes(built([built([x]), none]), made([made([x]), none])))
        const each = /** @type {(a: Term) => readonly Term[]} */ (a => [
            let_('y', a, a),
            add(a, a),
            trunc_sat(u(31), a),
            call('self', 'g', [a]),
            call_ref(a, [a]),
            make([['p', a]]),
            field(a, 'p'),
            variant(bool, 'true', a),
            match(a, [[['array'], 'y', a], [null, null, a]]),
            block('out', any, a),
            loop('again', [['i', f64, a]], a),
            br('out', a),
            next('again', [['i', a]]),
            if_(lt(a, a), a, a),
        ])
        const before = each(built([x]))
        const after = each(made([x]))
        assert(before.every((t, j) => makes(t, after[Number(j)])))
    },
    // Every other build stays: an empty one, a longer one, one whose count is another number or no literal, one whose
    // builder is no `array_begin`, and a call of another module or of another row.
    kept: () => {
        /** @type {readonly Term[]} */
        const nine = [...items(8), none]
        /** @type {readonly Term[]} */
        const stays = [
            built([]),
            built(nine),
            built([...nine, ...nine]),
            pushes(n(3n), [x]),
            pushes(get('k'), [x]),
            call('Arrays', 'array_seal', [call('Arrays', 'array_push', [get('b'), x])]),
            call('Arrays', 'array_seal', [get('b')]),
            call('Containers', 'array_seal', [call('Arrays', 'array_push', [call('Arrays', 'array_begin', [n(1n)]), x])]),
            call('Arrays', 'array_append', [call('Arrays', 'array_begin', [n(1n)]), x]),
            call('Arrays', 'array_push', [call('Arrays', 'array_begin', [n(1n)]), x]),
        ]
        assert(stays.every(t => makes(t, t)))
    },
    // The sizes are those of the module's own `Arrays`: with none, and with one of other rows, a build stays as it is.
    sizes: () => {
        const before = built([x, none])
        const one = /** @type {const} */ ({ ...iface, functions: iface.functions.filter(([name]) => name !== 'array_of_2') })
        assert(equal(whole({ ...of(before), imports: [] }).functions[0][1].body, before))
        assert(equal(whole({ ...of(before), imports: [['Arrays', one]] }).functions[0][1].body, before))
        assert(equal(whole({ ...of(before), imports: [['Other', iface], ['Arrays', iface]] }).functions[0][1].body, made([x, none])))
        const object = builtObject(properties(2))
        const noObject = /** @type {const} */ ({ ...iface, functions: iface.functions.filter(([name]) => name !== 'object_of_2') })
        assert(equal(whole({ ...of(object), imports: [['Arrays', noObject]] }).functions[0][1].body, object))
    },
    // A term that holds no other is itself.
    leaves: () => {
        /** @type {readonly Term[]} */
        const leaves = [lit(f64c, 1), x, none, codeOf('f'), trap('no')]
        assert(leaves.every(t => makes(t, t)))
    },
}
