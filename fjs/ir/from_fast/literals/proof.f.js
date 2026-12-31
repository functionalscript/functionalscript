/**
 * Proofs of [the boxed-literals pass](./module.f.js): which terms box a
 * number, each shape of term walked, and the constants that a module gets.
 *
 * @import { Module, Term } from '../../types.ts'
 */

import { assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { any, string } from '../../l0/module.f.js'
import { block, br, call, call_ref, constant, f64, f64c, field, get, int, let_, lit, loop, make, match, n, only, trap, u, variant } from '../../module.f.js'
import { boxed, literals, nameOf, prefixOf, replace } from './module.f.js'

/** `Any.from_f64` of the float literal `v`. @type {(v: number) => Term} */
const box = v => call('Any', 'from_f64', [lit(f64c, v)])

/** `Native.stringToBigInt` of the text `s`. @type {(s: string) => Term} */
const big = s => call('Native', 'stringToBigInt', [lit(string, s)])

/** The `k`th constant. @type {(k: number) => Term} */
const c = k => constant('self', nameOf(k))

/** The type of a boxed number. */
const number = only(any, 'number')

/** @type {Module} */
const module = {
    imports: [],
    constants: [['#c0', { type: any, value: box(5) }]],
    functions: [
        ['f', { params: [], result: any, body: let_('x', box(1), call('self', 'g', [get('x'), box(1), box(-0), box(0), box(NaN), box(NaN)])) }],
        ['g', { params: [], result: any, body: box(0) }],
    ],
    exports: ['f'],
}

export const proof = {
    boxed: () => {
        assertEq(boxed(box(1.5)), 1.5)
        assertEq(boxed(call('Any', 'from_f64', [lit(f64, 2)])), 2)
        assertEq(boxed(call('Any', 'from_f64', [get('x')])), null)
        assertEq(boxed(call('Any', 'from_bool', [lit(f64c, 1)])), null)
        assertEq(boxed(call('Other', 'from_f64', [lit(f64c, 1)])), null)
        assertEq(boxed(call('Any', 'from_f64', [])), null)
        assertEq(boxed(call('Any', 'from_f64', [n(1n)])), null)
        assertEq(boxed(get('x')), null)
        // A bigint is told by its decimal text, not by another text, which the native row refuses.
        assertEq(boxed(big('12')), 12n)
        assertEq(boxed(big('-3')), -3n)
        assertEq(['', '-', '1x', ' 1', '0x1'].every(t => boxed(big(t)) === null), true)
        // A text so long that the row may throw stays where it is evaluated.
        assertEq(boxed(big('1'.repeat(1024))), BigInt('1'.repeat(1024)))
        assertEq(boxed(big('1'.repeat(1025))), null)
        assertEq(boxed(call('Native', 'stringToBigInt', [n(1n)])), null)
        assertEq(boxed(call('Native', 'other', [lit(string, '1')])), null)
        assertEq(boxed(call('Other', 'stringToBigInt', [lit(string, '1')])), null)
    },
    // Each shape of term is walked, in its order, so the numbers are named by where they are first boxed.
    replace: () => {
        /** @type {(t: Term) => readonly [Term, readonly (number | bigint)[]]} */
        const of = t => replace([], t)
        assertStructurallySame(of(let_('a', box(1), box(2))), [let_('a', c(0), c(1)), [1, 2]])
        assertStructurallySame(of(['op', 'add', [box(1), box(1)]]), [['op', 'add', [c(0), c(0)]], [1]])
        assertStructurallySame(of(['op', 'trunc_sat', [box(1)], u(8)]), [['op', 'trunc_sat', [c(0)], u(8)], [1]])
        assertStructurallySame(of(call_ref(get('f'), [box(3)])), [call_ref(get('f'), [c(0)]), [3]])
        assertStructurallySame(of(make([['a', box(1)], ['b', box(2)]])), [make([['a', c(0)], ['b', c(1)]]), [1, 2]])
        assertStructurallySame(of(field(make([['a', box(1)]]), 'a')), [field(make([['a', c(0)]]), 'a'), [1]])
        assertStructurallySame(of(variant(any, 'v', box(1))), [variant(any, 'v', c(0)), [1]])
        assertStructurallySame(of(block('b', any, br('b', box(1)))), [block('b', any, br('b', c(0))), [1]])
        assertStructurallySame(of(match(box(1), [[['number'], 'x', box(2)], [null, null, trap('no')]])), [match(c(0), [[['number'], 'x', c(1)], [null, null, trap('no')]]), [1, 2]])
        assertStructurallySame(of(loop('l', [['i', any, box(1)]], br('l', make([['i', box(2)]])))), [loop('l', [['i', any, c(0)]], br('l', make([['i', c(1)]]))), [1, 2]])
        assertStructurallySame(of(lit(int(0n, 0n), 0n)), [lit(int(0n, 0n), 0n), []])
        // A number already named is read from its constant.
        assertStructurallySame(replace([7], box(7)), [c(0), [7]])
    },
    // The functions' numbers are constants before the module's own, `0` and `-0` two, and each `NaN` one.
    literals: () => {
        const m = literals(module)
        assertStructurallySame(m.constants, [
            [nameOf(0), { type: number, value: box(1) }],
            [nameOf(1), { type: number, value: box(-0) }],
            [nameOf(2), { type: number, value: box(0) }],
            [nameOf(3), { type: number, value: box(NaN) }],
            ['#c0', { type: any, value: box(5) }],
        ])
        assertStructurallySame(m.functions, [
            ['f', { params: [], result: any, body: let_('x', c(0), call('self', 'g', [get('x'), c(0), c(1), c(2), c(3), c(3)])) }],
            ['g', { params: [], result: any, body: c(2) }],
        ])
        assertEq(Object.is(boxed(assertNotNullish(m.constants)[1][1].value), -0), true)
        // A function that boxes none beside one that does is as it was.
        /** @type {Module['functions'][number]} */
        const bare = ['h', { params: [], result: any, body: get('x') }]
        assertEq(literals({ ...module, functions: [...module.functions, bare] }).functions[2][1], bare[1])
        // A bigint is a constant of its own, beside the number of the same value.
        const both = literals({ imports: [], functions: [['g', { params: [], result: any, body: call('self', 'g', [box(1), big('1'), big('1')]) }]], exports: [] })
        assertStructurallySame(both.constants, [[nameOf(0), { type: number, value: box(1) }], [nameOf(1), { type: only(any, 'bigint'), value: big('1') }]])
        assertStructurallySame(both.functions[0][1].body, call('self', 'g', [c(0), c(1), c(1)]))
        // A module that boxes no number is as it was.
        /** @type {Module} */
        const plain = { ...module, functions: [['g', { params: [], result: any, body: get('x') }]] }
        assertEq(literals(plain), plain)
        // A module with no constants of its own gets the numbers alone.
        assertStructurallySame(literals({ imports: [], functions: [['g', { params: [], result: any, body: box(4) }]], exports: [] }).constants, [[nameOf(0), { type: number, value: box(4) }]])
        // A module whose own constants start with `#n` gets names that none of them starts with.
        assertStructurallySame(literals({ imports: [], constants: [['#n0', { type: any, value: box(4) }], ['#nn', { type: any, value: box(5) }]], functions: [['g', { params: [], result: any, body: box(4) }]], exports: [] }), {
            imports: [],
            constants: [['#nnn0', { type: number, value: box(4) }], ['#n0', { type: any, value: box(4) }], ['#nn', { type: any, value: box(5) }]],
            functions: [['g', { params: [], result: any, body: constant('self', '#nnn0') }]],
            exports: [],
        })
    },
    prefixOf: () => {
        assertEq(prefixOf([]), '#n')
        assertEq(prefixOf(['#c0', 'n0', '#m']), '#n')
        assertEq(prefixOf(['#n0']), '#nn')
        assertEq(prefixOf(['#n0', '#nn1']), '#nnn')
    },
}
