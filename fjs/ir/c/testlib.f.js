/**
 * The modules that the C emitter's proofs read: those of
 * [`../testlib.f.js`](../testlib.f.js) that the emitter takes, the scalar
 * functions of `loops` and `records` among them, and `extras`, `kinds`,
 * `pointers`, `outside` and `packed`, the forms that they leave out, then `hosted`, whose host gives its
 * functions, and `made`, whose host makes its literal, so the proof of
 * each is its text alone. [`proof.f.js`](./proof.f.js) holds the C text of
 * each, and [`proof.mjs`](./proof.mjs) runs it.
 *
 * Data only, so no proof of its own: what each module is, is checked
 * wherever it is read.
 *
 * @import { Module, Term } from '../types.ts'
 */

import {
    add, as, bool, call, call_ref, code, code_at, code_bits, codeOf, code_unit_of, constant, eq, extractsCodeUnits, f64, fn, get, i, if_, int,
    let_, lit, loop, lt, make, match, mul, n, never, next, own, rem, return_, seal, sealed, signature, sub, trap, u, unit, unseal,
} from '../module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { addressing, bits, corners, counting, guarded, loops, narrowing, records, samples, sealing, tagging, trapSites } from '../testlib.f.js'
import { memory } from '../l0/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { assertOk } from '../../asserts/module.f.js'

/** The functions of a module by their names, which import nothing. @type {(m: Module, names: readonly string[]) => Module} */
const pick = (m, names) => {
    const picked = fromEntries(names.map(x => /** @type {const} */ ([x, true])))
    return {
        imports: [],
        functions: m.functions.filter(([name]) => at(name)(picked) !== null),
        exports: m.exports.filter(name => at(name)(picked) !== null),
    }
}

/**
 * The forms that the test modules leave out: a call whose result is `unit`,
 * a `return` of `unit`, `rem`, a `let` of a literal, a function
 * of the module that it exports not, a loop parameter whose next value is
 * itself, a negative literal in an unsigned word, the floats that a decimal
 * spells not, the ends of signed words, and a trap whose text C escapes,
 * and a closed brand.
 *
 * @type {Module}
 */
export const extras = {
    imports: [],
    functions: [
        ['nothing', fn([['x', f64]], unit, () => make([]))],
        ['quit', fn([['x', bool]], unit, x => if_(x, return_(make([])), make([])))],
        ['rest', fn([['x', u(8)]], int(0n, 4n), x => let_('d', n(5n), d => rem(x, d)))],
        ['after', fn([['x', f64]], f64, x => let_('u', call('self', 'nothing', [x]), () => x))],
        ['count', fn([['x', f64], ['k', u(8)]], f64, (x, k) => loop('L', [['y', f64, x], ['j', u(8), k]], (y, j) =>
            if_(lt(n(0n), j), next('L', [['y', y], ['j', sub(j, n(1n))]]), y)))],
        ['less', fn([['x', u(8)]], int(-1n, 254n), x => add(x, n(-1n)))],
        ['floats', fn([['x', bool], ['y', bool]], f64, (x, y) => if_(x, lit(f64, NaN), if_(y, lit(f64, -Infinity), lit(f64, -0))))],
        ['big', fn([['x', bool]], f64, x => if_(x, lit(f64, 1e21), lit(f64, -2.5)))],
        ['ends', fn([['x', bool]], i(32), x => if_(x, lit(i(32), -(1n << 31n)), lit(i(32), -7n)))],
        ['ends64', fn([['x', bool]], i(64), x => if_(x, lit(i(64), -(1n << 63n)), lit(i(64), -(1n << 40n))))],
        ['refused', fn([['x', bool]], f64, x => if_(x, trap('a "quoted" \\ café'), lit(f64, 1)))],
        ['unit', extractsCodeUnits(fn([['x', u(16)]], u(64), x => as(u(64), code_unit_of(x))))],
    ],
    exports: ['quit', 'rest', 'after', 'count', 'less', 'floats', 'big', 'ends', 'ends64', 'refused', 'unit'],
}

/** A value of `kinds`, which its module defines. */
const k = sealed('K', 'k')

/**
 * The forms of a `match` of a sealed type that the test modules leave out:
 * an arm between the first and the `else`, an arm that tests two variants,
 * an arm's name read, an operand that is no `get`, one arm alone, and arms
 * that all trap; over a type of an `i32` carrier, whose `kind` is the rest
 * of its bits by 3.
 *
 * @type {Module}
 */
export const kinds = {
    imports: [],
    defines: { name: 'K', types: [['k', { variants: ['a', 'b', 'c', 'd'], kind: 'kindOf', carrier: 'i32' }]] },
    functions: [
        ['kindOf', fn([['v', k]], int(0n, 3n), v => rem(unseal(v), n(4n)))],
        ['made', fn([['x', u(32)]], k, x => seal(k, x))],
        ['pick', fn([['v', k]], u(32), v => match(let_('u', v, u => u), [
            [['a'], null, n(1n)],
            [['b', 'd'], 'w', unseal(get('w'))],
            [null, null, n(3n)],
        ]))],
        ['one', fn([['v', k]], u(32), v => match(v, [[null, 'w', unseal(get('w'))]]))],
        ['fails', fn([['v', k]], f64, v => match(let_('u', v, u => u), [[['a'], null, trap('an a')], [null, null, trap('no a')]]))],
    ],
    exports: ['made', 'pick', 'one', 'fails'],
}

/** A code value of a function of a float. */
const ofFloat = code([['borrow', f64]], f64)

/** A code value of a function of a byte, which no function of `pointers` is. */
const ofByte = code([['borrow', u(8)]], f64)

/** A code value of a function of nothing. */
const ofNothing = code([], f64)
const ofNever = code([], never)

/**
 * Code values and `call_ref`s: two functions of one signature, picked by a
 * `bool`, and one of another; a constant that holds a code value and one
 * that a call through it sets at `init`; and an index made into a code
 * value with `code_at`, which traps past the table and where its function
 * has another signature, as `call_indirect` does, and always where no
 * function of the table has its signature, where a value that the call
 * would answer is read too. `code_at` needs a module that
 * defines a sealed type. A constant's loop is a label of `init`.
 *
 * @type {Module}
 */
export const pointers = {
    imports: [],
    defines: { name: 'P', types: [['p', { variants: ['p'], carrier: 'i32' }]] },
    constants: [
        ['doubler', { type: ofFloat, value: codeOf('twice') }],
        ['eight', { type: f64, value: call_ref(constant('self', 'doubler'), [lit(f64, 4)]) }],
        ['ten', { type: f64, value: loop('L', [['x', f64, lit(f64, 0)]], x => if_(lt(x, lit(f64, 10)), next('L', [['x', add(x, lit(f64, 1))]]), x)) }],
    ],
    functions: [
        ['inc', fn([['x', f64]], f64, x => add(x, lit(f64, 1)))],
        ['twice', fn([['x', f64]], f64, x => mul(x, lit(f64, 2)))],
        ['seven', fn([], f64, () => lit(f64, 7))],
        ['apply', fn([['b', bool], ['x', f64]], f64, (b, x) => call_ref(if_(b, codeOf('inc'), codeOf('twice')), [x]))],
        ['eight', fn([], f64, () => constant('self', 'eight'))],
        ['ten', fn([], f64, () => constant('self', 'ten'))],
        ['index', fn([['b', bool]], u(31), b => if_(b, code_bits(codeOf('seven')), code_bits(constant('self', 'doubler'))))],
        ['at', fn([['k', u(8)], ['x', f64]], f64, (k, x) => call_ref(code_at(ofFloat, k), [x]))],
        ['none', fn([['k', u(8)]], f64, k => call_ref(code_at(ofNothing, k), []))],
        ['keep', fn([['c', ofByte]], u(31), c => code_bits(c))],
        ['wild', fn([['k', u(8)]], f64, k => call_ref(code_at(ofByte, k), [k]))],
        ['wildSum', fn([['k', u(8)]], f64, k => let_('v', call_ref(code_at(ofByte, k), [k]), v => add(v, lit(f64, 1))))],
        ['keepEnd', fn([['c', ofNever]], u(31), c => code_bits(c))],
        ['wildEnd', fn([['b', bool], ['k', u(8)]], f64, (b, k) => if_(b, lit(f64, 1), call_ref(code_at(ofNever, k), [])))],
    ],
    exports: ['apply', 'eight', 'ten', 'index', 'at', 'none', 'wild', 'wildSum', 'wildEnd'],
}

/** A call of a function of L0's `Memory`. @type {(name: string, ...args: readonly Term[]) => Term} */
const memoryOf = (name, ...args) => call('Memory', name, args)

/**
 * Addresses past the memory of a page, which WASM traps at and C's guard
 * pages fault at: a load of each width, a store, which a load reads back,
 * and a copy, whose ranges are checked first, even where it copies no byte.
 *
 * @type {Module}
 */
export const outside = {
    imports: [memory],
    functions: [
        ['read8', fn([['a', u(32)]], u(8), a => memoryOf('load8', a))],
        ['read32', fn([['a', u(32)]], u(32), a => memoryOf('load32', a))],
        ['read64', fn([['a', u(32)]], u(64), a => memoryOf('load64', a))],
        ['write16', fn([['a', u(32)], ['v', u(16)]], u(16), (a, v) => let_('s', memoryOf('store16', a, v), () => memoryOf('load16', a)))],
        ['moved', fn([['to', u(32)], ['from', u(32)], ['n', u(8)]], u(8), (to, from, k) => let_('c', memoryOf('copy', to, from, k), () => k))],
    ],
    exports: ['read8', 'read32', 'read64', 'write16', 'moved'],
}

/** A string of `Txt`. */
const txt = sealed('Txt', 't')

/**
 * String literals whose type's encoding packs them, so that no host makes
 * them: the empty one and one of two units, short, the bits of their units
 * above a tag, and two longer ones, each a block of the data segment, its
 * length then its units, eight-aligned, whose address the bits hold; and a
 * load of each byte of the segment, which `fjs_start` copies to where the
 * WASM emitter's loader puts it. The type is counted, so its interface
 * names a `dup` and a `drop`, but each literal is of a copy variant.
 *
 * @type {Module}
 */
export const packed = {
    imports: [memory, ['Txt', {
        abi: 'fjs:l0',
        types: [['t', {
            variants: ['string'], carrier: 'i64', dup: 'dup', drop: 'drop', copy: ['string'],
            literal: { variant: 'string', module: 'Txt', member: 'make', encoding: { carrier: 'i64', staticTag: 0x7ffc_0000_0000_0000n, unitShift: 8n, shortTags: [0x10n, 0x11n, 0x12n] } },
        }]],
        functions: [
            ['make', signature([['p', u(32)], ['n', u(32)]], txt)],
            ['dup', signature([['v', txt]], txt)],
            ['drop', signature([own('v', txt)], unit)],
        ],
    }]],
    functions: [
        ['empty', fn([], txt, () => lit(txt, ''))],
        ['two', fn([], txt, () => lit(txt, 'ab'))],
        ['long', fn([], txt, () => lit(txt, 'hello'))],
        ['wide', fn([], txt, () => lit(txt, 'h\u00e9llo w\u00f6rld \u{1f600}'))],
        ['again', fn([], txt, () => lit(txt, 'hello'))],
        ['byte', fn([['k', u(8)]], u(8), k => memoryOf('load8', add(n(0x100n), k)))],
    ],
    exports: ['empty', 'two', 'long', 'wide', 'again', 'byte'],
}

/** A string of `Str`, which a host makes. */
const str = sealed('Str', 's')

/**
 * A module that answers a string literal of an interface's counted type,
 * whose encoding the type names not, so that `fjs_start` calls its maker,
 * a function of the host, with the address and the length of its units in
 * the data segment. Its proof is its text.
 *
 * @type {Module}
 */
export const made = {
    imports: [['Str', {
        abi: 'test:str',
        types: [['s', { variants: ['string'], carrier: 'i64', dup: 'dup', drop: 'drop', copy: ['string'], literal: { variant: 'string', module: 'Str', member: 'make' } }]],
        functions: [
            ['make', signature([['p', u(32)], ['n', u(32)]], str)],
            ['dup', signature([['v', str]], str)],
            ['drop', signature([own('v', str)], unit)],
        ],
    }]],
    functions: [['hi', fn([], str, () => lit(str, 'hi'))]],
    exports: ['hi'],
}

/** A value of `Host`, which a host gives. */
const h = sealed('Host', 'h')

/**
 * A module that imports an interface of a sealed type, whose `kind` the
 * host answers: its functions are C functions that the host defines, and
 * its constant a C constant, declared after the prelude. `grow` gives back
 * its owned argument, so it answers nothing and the call's value is that
 * argument's. Its proof is its text, since no host gives them yet.
 *
 * @type {Module}
 */
export const hosted = {
    imports: [['Host', {
        abi: 'test:host',
        types: [['h', { variants: ['x', 'y'], kind: 'kind', carrier: 'i64' }]],
        functions: [
            ['kind', signature([['v', h]], int(0n, 1n))],
            ['make', signature([], h)],
            ['read', signature([['v', h], ['k', u(8)]], f64)],
            ['close', signature([own('v', h)], unit)],
            ['grow', signature([['k', u(8)], own('v', h)], h, 'v')],
        ],
        constants: [['origin', h]],
    }], ['Log', { abi: 'test:log', types: [], functions: [['note', signature([['x', f64]], unit)]] }]],
    functions: [
        ['first', fn([['k', u(8)]], f64, k => let_('v', call('Host', 'make', []), v =>
            let_('a', match(v, [[['x'], 'w', call('Host', 'read', [get('w'), k])], [null, null, lit(f64, 0)]]), a =>
                let_('g', call('Host', 'grow', [k, v]), g =>
                    let_('d', call('Host', 'close', [g]), () => a)))))],
        ['origin', fn([['k', u(8)]], f64, k => let_('x', call('Host', 'read', [constant('Host', 'origin'), k]), x => let_('d', call('Log', 'note', [x]), () => x)))],
    ],
    exports: ['first', 'origin'],
}

/** Each module that the C emitter takes and its proofs run, by its name. */
export const modules = /** @type {const} */ ({
    samples,
    corners,
    bits,
    narrowing,
    loops: pick(loops, ['factorial', 'triangle', 'index', 'indexOfSum', 'three', 'toU31', 'toI32', 'toU32', 'toSmall', 'toU64', 'toI64', 'toWide', 'toNegative']),
    records: pick(records, ['midpoint', 'fib', 'choose', 'middle', 'widened', 'nested', 'steps']),
    extras,
    sealing,
    tagging,
    // The lifetime pass adds the copies and drops of its counted cells, as a program's pipeline does.
    counting: assertOk(lifetime(counting)),
    kinds,
    guarded,
    trapSites,
    pointers,
    addressing,
    outside,
    packed,
})
