/**
 * Host proofs of the emitter: what only a WebAssembly engine can settle.
 *
 * [`proof.f.js`](./proof.f.js) holds the WAT that the emitter writes.
 * Whether that is a module an engine accepts, and whether it computes what
 * the IR means, needs an engine, and FunctionalScript runs no WebAssembly.
 * So each module of [`testlib.f.js`](../testlib.f.js) is compiled here by
 * the host's engine, and every function it exports is called on the edges of
 * its parameters' types and compared with a JavaScript twin, which computes
 * the same in exact integers and IEEE doubles, as
 * [`testlib.mjs`](./testlib.mjs) does it. The twins of the functions over
 * values of unknown kind are L1's own `toBoolean`, `stringEquals`,
 * `stringLess` and `stringIndex`, and the functions of the
 * [L0 view](../../wasm/runtime/l0/module.f.js) that they read. Where a
 * function loops as often as its argument says, or reads a float as an
 * integer, its inputs are chosen: small counts, and the floats beside each
 * bound that it saturates to or traps past.
 *
 * @import { StringMap } from '../../types/object/types.ts'
 * @import { Module, Term } from '../types.ts'
 * @import { _Twin, _Value } from './types.ts'
 */

import { assert, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { emit } from './module.f.js'
import { inline } from '../inline/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { ARRAY, FUNCTION, OBJECT, STRING, asNumber, kind, length } from '../../wasm/runtime/l0/module.f.js'
import { stringEquals, stringIndex, stringLess, toBoolean } from '../../wasm/runtime/l1/module.f.js'
import { any, array, container, func, l0 } from '../l0/module.f.js'
import { add, call, call_ref, code, codeOf, constant, eq, f64, fn, get, hint, if_, let_, lit, make, n, own, release, seal as sealValue, sealed, signature, u, unit, unseal } from '../module.f.js'
import { addressing, arrays, bits, constants, corners, counter, counting, guarded, holding, ledger, literals, loops, narrowing, records, samples, sharing, tagging, token, unknown } from '../testlib.f.js'
import { edges, held, product, run, spellings, trap } from './testlib.mjs'
import { ownedReadyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

// arrays

/** @type {(k: Term) => Term} */
const begin = k => call('Containers', 'begin_array', [k])

/** @type {(b: Term, v: Term) => Term} */
const push = (b, v) => call('Containers', 'push', [b, v])

/** @type {(b: Term) => Term} */
const seal = b => call('Containers', 'seal', [b])

// values

/** @type {(v: _Value) => bigint} */
const int = v => (assert(typeof v === 'bigint', v), v)

/** @type {(v: _Value) => number} */
const num = v => (assert(typeof v === 'number', v), v)

/** @type {(v: _Value) => boolean} */
const bit = v => (assert(typeof v === 'boolean', v), v)

// twins

/** @type {(x: number, k: number) => number} */
const pow = (x, k) => k <= 0 ? 1 : x * pow(x, k - 1)

/** The 64 bits of a float. @type {(x: number) => bigint} */
const bitsOf = x => {
    const view = new DataView(new ArrayBuffer(8))
    view.setFloat64(0, x)
    return view.getBigUint64(0)
}

/** The float of 64 bits. @type {(b: bigint) => number} */
const ofBits = b => {
    const view = new DataView(new ArrayBuffer(8))
    view.setBigUint64(0, b)
    return view.getFloat64(0)
}

/** @type {(a: number, b: number) => number} */
const hypot = (a, b) => Math.sqrt(a * a + b * b)

/** `x!` as a loop of floats counts it down: `1` where `x` is not above `0`. @type {(x: number) => number} */
const factorial = x => {
    let k = x
    let acc = 1
    while (0 < k) {
        acc = acc * k
        k = k - 1
    }
    return acc
}

/** `0 + 1 + ... + (n - 1)` for the first `n` at least `x`, one unit at a time. @type {(x: number) => number} */
const triangle = x => {
    let i = 0
    let s = 0
    while (i < x) {
        let j = 0
        let t = s
        while (j < i) {
            j = j + 1
            t = t + 1
        }
        i = i + 1
        s = t
    }
    return s
}

/** The `x`-th Fibonacci number, counted up in floats: `0` where `x` is not above `0`. @type {(x: number) => number} */
const fib = x => {
    let a = 0
    let b = 1
    let k = 0
    while (k < x) {
        const c = a + b
        a = b
        b = c
        k = k + 1
    }
    return a
}

/** The Fibonacci number that `steps` reaches, counted down from `x`, as `factorial` counts. @type {(x: number) => number} */
const steps = x => {
    let k = x
    let lo = 0
    let hi = 1
    while (0 < k) {
        const c = lo + hi
        lo = hi
        hi = c
        k = k - 1
    }
    return lo
}

/** The integer that a float holds exactly, in `lo` to `hi`; a throw for any other float. @type {(lo: number, hi: number) => (x: number) => bigint} */
const exactly = (lo, hi) => x => {
    if (!Number.isInteger(x) || x < lo || hi < x) { trap('inexact') }
    return BigInt(x)
}

/** An index of a string: the integer that a float holds exactly, in `0` to `2 ** 31 - 1`. */
const index = exactly(0, 0x7fff_ffff)

/**
 * A float cut to an integer of `lo` to `hi`, as `trunc_sat` cuts it: toward
 * zero, `NaN` as zero, and the bound past which it lies.
 *
 * @type {(lo: bigint, hi: bigint) => _Twin}
 */
const saturated = (lo, hi) => ([x]) => {
    const n = num(x)
    const k = n !== n ? 0n : n <= Number(lo) ? lo : Number(hi) <= n ? hi : BigInt(Math.trunc(n))
    return k < lo ? lo : hi < k ? hi : k
}

/**
 * Whether a memory grows by `k` pages, of those that the proof asks for, on
 * either host: 0, 1 and 2 pages fit, and 65,536 never does, since with the
 * page or more that a memory starts with they pass the most that a 32-bit
 * address reaches.
 *
 * @type {(k: _Value) => boolean}
 */
const grows = k => int(k) < 0x1_0000n

/** What each exported function computes, on the same arguments. @type {StringMap<_Twin>} */
const twins = {
    max: ([a, b]) => num(a) < num(b) ? b : a,
    sum: ([a, b]) => int(a) + int(b),
    sign: ([x]) => int(x) < 0n ? -1n : x === 0n ? 0n : 1n,
    clamp: ([x, lo, hi]) => int(x) < int(lo) ? lo : int(hi) < int(x) ? hi : x,
    area: ([w, h]) => int(w) * int(h),
    diff: ([a, b]) => int(a) - int(b),
    double: ([a]) => int(a) + int(a),
    delta: ([a, b]) => int(a) - int(b),
    product: ([a, b]) => int(a) * int(b),
    same: ([a, b]) => int(a) === int(b),
    lessU32: ([a, b]) => int(a) < int(b),
    lessMixed: ([a, b]) => int(a) < int(b),
    lessU64: ([a, b]) => int(a) < int(b),
    atMost: ([a, b]) => int(a) <= int(b),
    atMostU32: ([a, b]) => int(a) <= int(b),
    atMostI64: ([a, b]) => int(a) <= int(b),
    atMostU64: ([a, b]) => int(a) <= int(b),
    notEqual: ([a, b]) => int(a) !== int(b),
    toFloat: ([a]) => Number(int(a)),
    toFloatSigned: ([a]) => Number(int(a)),
    toFloatWide: ([a]) => Number(int(a)),
    average: ([a, b]) => Number(int(a) + int(b)) / 2,
    magnitude: ([x]) => Math.abs(-num(x)),
    hypot: ([a, b]) => hypot(num(a), num(b)),
    distance: ([x, y, p, q]) => hypot(num(p) - num(x), num(q) - num(y)),
    safeDiv: ([a, b]) => num(b) === 0 ? 0 : num(a) / num(b),
    pow: ([x, k]) => pow(num(x), num(k)),
    pick: ([a, b]) => (0 < num(a) ? num(a) : 0 < num(b) ? num(b) : 0) + 1,
    xor: ([a, b]) => bit(a) ? !bit(b) : b,
    topU32: () => 0xffff_ffffn,
    topU64: () => 0xffff_ffff_ffff_ffffn,
    bottomI64: () => -(1n << 63n),
    wide: ([x]) => bit(x) ? 1n : 1n << 40n,
    unitLocal: () => true,
    oneArm: () => 1,
    falseFirst: ([a]) => bit(a) ? 1 : 0,
    neverBlock: ([x]) => x,
    neverIf: ([a]) => bit(a) ? 1 : 2,
    guarded: ([, x]) => x,
    twice: ([a]) => a,
    toBoolean: ([v]) => toBoolean(held(v)),
    kindOf: ([v]) => BigInt(kind(held(v))),
    isNumber: ([v]) => typeof held(v) === 'number',
    size: ([v]) => [STRING, ARRAY, OBJECT, FUNCTION].includes(kind(held(v))) ? BigInt(length(held(v))) : 0n,
    tag: ([v]) => BigInt(kind(held(v))),
    number: ([v]) => asNumber(held(v)),
    fail: () => trap('no answer'),
    falsy: ([v]) => !toBoolean(held(v)),
    stringEquals: ([a, b]) => stringEquals(held(a), held(b)),
    stringLess: ([a, b]) => stringLess(held(a), held(b)),
    factorial: ([x]) => factorial(num(x)),
    triangle: ([x]) => triangle(num(x)),
    kindAfter: ([v]) => BigInt(kind(held(v))),
    index: ([x]) => index(num(x)),
    indexOfSum: ([x]) => index(num(x) + 1),
    three: () => 3n,
    toU31: saturated(0n, 0x7fff_ffffn),
    toI32: saturated(-(1n << 31n), 0x7fff_ffffn),
    toU32: saturated(0n, 0xffff_ffffn),
    toSmall: saturated(-5n, 300n),
    toU64: saturated(0n, (1n << 64n) - 1n),
    toI64: saturated(-(1n << 63n), (1n << 63n) - 1n),
    toWide: saturated(10n, 1n << 40n),
    toNegative: saturated(-(1n << 40n), -3n),
    stringIndex: ([s]) => stringIndex(held(s)),
    midpoint: ([a, b]) => (num(a) + num(b)) / 2,
    fib: ([x]) => fib(num(x)),
    choose: ([k, x, y]) => bit(k) ? int(x) : int(y),
    middle: ([k, x]) => bit(k) ? 2 : -num(x),
    widened: ([, y]) => int(y),
    nested: ([x]) => num(x) * num(x) - num(x),
    steps: ([x]) => steps(num(x)),
    describe: ([v]) => typeof held(v) === 'number' ? asNumber(held(v)) : 0,
    kindOfFirst: ([v]) => BigInt(kind(held(v))),
    halve: ([x]) => num(x) * 0.5,
    eighth: () => 0.125,
    answer: () => 42n,
    far: () => -(1n << 40n),
    less: () => false,
    six: () => 6,
    aa: () => ({ any: 'aa' }),
    lengthOfAa: () => 2n,
    nothingKind: () => BigInt(kind(null)),
    truth: ([b]) => b,
    orUndefined: ([v]) => ({ any: typeof held(v) === 'number' ? held(v) : undefined }),
    empty: () => ({ any: '' }),
    hello: () => ({ any: 'hello' }),
    greeting: () => ({ any: 'hello, world' }),
    accent: () => 4n,
    smile: () => 0xde00n,
    suffixed: ([s]) => ({ any: `${held(s)}hello` }),
    emptyArray: () => ({ any: [] }),
    pairOf: ([a, b]) => ({ any: [held(a), held(b)] }),
    lettersAnd: ([v]) => ({ any: [['a', 'b'], held(v)] }),
    bound: ([v]) => ({ any: [held(v)] }),
    repeated: ([v, k]) => ({ any: Array.from({ length: Number(int(k)) }, () => held(v)) }),
    itemCount: () => 1n,
    mask: ([a, b]) => int(a) & int(b),
    either: ([a, b]) => int(a) | int(b),
    flip: ([a, b]) => int(a) ^ int(b),
    reference: ([k, p]) => int(k) << 48n | int(p) << 2n,
    shifted: ([a, k]) => int(a) << int(k) ^ int(a) >> int(k),
    drained: ([a, k]) => int(a) >> int(k),
    nibble: ([x]) => int(x) >> 48n & 15n,
    bitsOf: ([x]) => bitsOf(num(x)),
    ofBits: ([b]) => ofBits(int(b)),
    signOf: ([x]) => bitsOf(num(x)) >> 63n,
    negBits: ([x]) => Number.isNaN(num(x)) ? 0x7FF8_0000_0000_0000n : bitsOf(-num(x)),
    stored8: ([, v]) => v,
    stored16: ([, v]) => v,
    stored32: ([, v]) => v,
    stored64: ([, v]) => v,
    lowFirst: ([, v]) => int(v) & 0xffffn,
    copied: ([, v]) => v,
    grown: ([k]) => grows(k) ? 0n : -1n,
    after: ([k]) => grows(k) ? int(k) : 0n,
    fitted: ([a, b]) => int(a) + int(b) <= 0xFFFF_FFFFn ? int(a) + int(b) : 0n,
    low: ([w]) => int(w) < 0x1_0000_0000n ? w : 0n,
    nonzero: ([w]) => w === 0n ? 1n : w,
    withinFive: ([x]) => int(x) < -5n ? -5n : int(x) <= 5n ? x : 5n,
}

/** Values of `any` for the string comparisons: strings that share a prefix, the two ends of a unit, a pair of surrogates, and values of other kinds, which trap. */
const texts = ['', 'a', 'ab', 'ac', 'b', 'ba', '\uffff', '\u{1F600}', [], 0, undefined].map(v => ({ any: v }))


/** Small counts, which loops end on, beside the floats that end a loop at once. */
const counts = [0, -0, 1, 2, 2.5, 3, 5, 10, -1, -Infinity, NaN, 5e-324]

/** Floats beside each bound of an index or of `trunc_sat`'s ranges, and the edges of a float. */
const bounds = [
    ...edges(['f64']), 3, -1, 9.5, 10.5, 300.5, 301, -5.5, -6, 0x7fff_ffff, 2 ** 31, 0xffff_ffff, 2 ** 32,
    2 ** 40, 2 ** 40 + 1, -(2 ** 40) - 1, 2 ** 63, 2 ** 64, -(2 ** 63), -(2 ** 64),
]

/** One argument of each of the values. @type {(xs: readonly _Value[]) => readonly (readonly _Value[])[]} */
const each = xs => xs.map(x => [x])

/**
 * Offsets for a store and a load of `bytes` bytes, in the page that the
 * call grows for itself: the page's first byte, one that is not aligned, and
 * the last place where the bytes fit.
 *
 * @type {(bytes: bigint) => readonly _Value[]}
 */
const offsets = bytes => [0n, 3n, 0x1_0000n - bytes]

/** Pages to grow by: none, one, two, and more than a 32-bit address reaches, where `grow` answers `-1`. */
const growths = each([0n, 1n, 2n, 0x1_0000n])

/**
 * The arguments of the functions that the edges do not suit: `pow` recurses
 * `k` times, `guarded` never returns where its `a` is `true`, the loops run
 * as often as a float says, the string comparisons need strings that part
 * late, and an index and `trunc_sat` the floats beside their bounds.
 *
 * @type {StringMap<readonly (readonly _Value[])[]>}
 */
const inputs = {
    pow: product([edges(['f64']), [0, -0, 1, 2, 10, -1, 0.5, 3.5]]),
    guarded: product([[false], edges(['f64'])]),
    stringEquals: product([texts, texts]),
    stringLess: product([texts, texts]),
    factorial: each([...counts, 170, 171]),
    triangle: each(counts),
    kindAfter: product([edges(any), [0, 1, 3, -1, NaN]]),
    index: each(bounds),
    indexOfSum: each(bounds),
    toU31: each(bounds),
    toI32: each(bounds),
    toU32: each(bounds),
    toSmall: each(bounds),
    toU64: each(bounds),
    toI64: each(bounds),
    toWide: each(bounds),
    toNegative: each(bounds),
    stringIndex: each(spellings),
    fib: each([...counts, 20, 78.5]),
    steps: each(counts),
    stored8: product([offsets(1n), edges(u(8))]),
    stored16: product([offsets(2n), edges(u(16))]),
    stored32: product([offsets(4n), edges(u(32))]),
    stored64: product([offsets(8n), edges(u(64))]),
    lowFirst: product([offsets(8n), edges(u(64))]),
    copied: product([offsets(12n), edges(u(64))]),
    low: each([0n, 1n, 0xFFFF_FFFFn, 0x1_0000_0000n, 0x1_0000_0001n, 0xFFFF_FFFF_FFFF_FFFFn]),
    withinFive: each([-(1n << 63n), -6n, -5n, -4n, 0n, 4n, 5n, 6n, (1n << 63n) - 1n]),
    grown: growths,
    after: growths,
}

/** Compile a fixture for direct instantiation, without the runtime host.
 * @type {(m: Module) => WebAssembly.Module}
 */
export const compiledOf = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(ownedWasm(m))))))

/**
 * What a call throws, `null` where it returns: an engine's refusal or trap,
 * which no FunctionalScript value is, so the runner's `throw` key could not
 * tell one from another.
 *
 * @type {(f: () => unknown) => unknown}
 */
export const thrown = f => {
    try { f() } catch (e) { return e }
    return null
}

/**
 * The events that a provider of `testlib.f.js` logged in its memory, each
 * its name of `ops`, from 1, and its value's number.
 *
 * @type {(memory: WebAssembly.Memory, ops: readonly string[]) => readonly string[]}
 */
export const logOf = (memory, ops) => {
    const view = new DataView(memory.buffer)
    return Array.from({ length: Number(view.getBigUint64(16, true)) }, (_, k) => view.getBigUint64(24 + 8 * k, true))
        .map(e => `${ops[Number(e & 0xFFn) - 1]} ${e >> 8n}`)
}

/** The same ledger, with its nominal resource defined by the provider.
 * Raw operations stay internal. Only close consumes the token.
 * @type {Module}
 */
export const definingLedger = {
    ...ledger,
    defines: { name: 'Token', types: token[1].types },
    functions: [
        ...ledger.functions.map(([name, f]) => /** @type {const} */ ([name === 'live' ? name : 'raw_' + name, f])),
        ['open', fn([], sealed('Token', 'res'), () => sealValue(sealed('Token', 'res'), call('self', 'raw_open', [])))],
        ['peek', fn([['r', sealed('Token', 'res')]], f64, r => call('self', 'raw_peek', [unseal(r)]))],
        ['close', fn([own('r', sealed('Token', 'res'))], unit, r => call('self', 'raw_close', [release(r)]))],
    ],
}

/** A consumer transfers its token through an owning indirect call. @type {Module} */
const indirectHolding = {
    imports: [token],
    functions: [
        ['take', fn([own('r', sealed('Token', 'res'))], unit, r => call('Token', 'close', [r]))],
        ['run', fn([], f64, () => let_('r', call('Token', 'open', []), r =>
            let_('a', call('Token', 'peek', [r]), a =>
                let_('d', call_ref(codeOf('take'), [r]), () => a))))],
    ],
    exports: ['run'],
}

/** Runtime selection between two owning callees. @type {Module} */
const dynamicHolding = {
    imports: [token],
    functions: [
        ['take', fn([own('r', sealed('Token', 'res'))], f64, r =>
            let_('d', call('Token', 'close', [r]), () => lit(f64, 10)))],
        ['inspect', fn([own('r', sealed('Token', 'res'))], f64, r =>
            let_('v', call('Token', 'peek', [r]), v =>
                let_('d', call('Token', 'close', [r]), () => v)))],
        ['choose', hint({ inline: 'always' }, fn([['choice', f64]], code([['own', sealed('Token', 'res')]], f64), choice =>
            if_(eq(choice, lit(f64, 0)), codeOf('take'), codeOf('inspect'))))],
        ['apply', fn([['c', code([['own', sealed('Token', 'res')]], f64)],
            own('r', sealed('Token', 'res'))], f64, (c, r) => call_ref(c, [r]))],
        ['run', fn([['choice', f64]], f64, choice =>
            let_('r', call('Token', 'open', []), r =>
                call('self', 'apply', [
                    call('self', 'choose', [choice]), r,
                ])))],
    ],
    exports: ['run'],
}

/** The ledger, and `holding` after the lifetime pass, compiled. */
const resourceModules = () => ({ provider: compiledOf(ledger), consumer: compiledOf(assertOk(lifetime(holding))) })

/**
 * A function of `holding` on a fresh ledger of its own, and the ledger's
 * books after it: its events and the number of live tokens, which the
 * ledger's own loop counts.
 *
 * @type {(name: string) => { readonly f: Function, readonly books: () => { readonly events: readonly string[], readonly live: unknown } }}
 */
const resourceCall = name => {
    const { consumer, provider } = resourceModules()
    const memory = new WebAssembly.Memory({ initial: 1 })
    const exports = new WebAssembly.Instance(provider, { 'fjs:l0': { memory } }).exports
    const { live } = exports
    const f = new WebAssembly.Instance(consumer, { 'test:token': exports }).exports[name]
    assert(typeof f === 'function' && typeof live === 'function')
    return { f, books: () => ({ events: logOf(memory, ['open', 'peek', 'close']), live: live() }) }
}

/**
 * A consumer that declares one function, of two `f64`s, of an interface,
 * and calls it.
 *
 * @type {(name: string) => Module}
 */
const arithmetic = name => ({
    imports: [['Arithmetic', {
        abi: 'test:arithmetic',
        types: [],
        functions: [[name, signature([['a', f64], ['b', f64]], f64)]],
    }]],
    functions: [['f', fn([['a', f64], ['b', f64]], f64, (a, b) => call('Arithmetic', name, [a, b]))]],
    exports: ['f'],
})

/** A `close` of the ledger's WASM type that closes nothing. @type {Module} */
const ignoring = {
    imports: [],
    functions: [['close', fn([['id', u(64)]], unit, () => make([]))]],
    exports: ['close'],
}

/** A module with a constant, 42, which `scale` adds. @type {Module} */
const based = {
    imports: [],
    constants: [['base', { type: f64, value: add(lit(f64, 40), lit(f64, 2)) }]],
    functions: [['scale', fn([['x', f64]], f64, x => add(x, constant('self', 'base')))]],
    exports: ['scale'],
}

/** A consumer of `based`'s interface, its function and its constant. @type {Module} */
const basing = {
    imports: [['Based', {
        abi: 'test:based',
        types: [],
        constants: [['base', f64]],
        functions: [['scale', signature([['x', f64]], f64)]],
    }]],
    functions: [['f', fn([], f64, () => add(call('Based', 'scale', [lit(f64, 1)]), constant('Based', 'base')))]],
    exports: ['f'],
}

export const proof = {
    // The engine accepts and executes scalar IR without any host imports.
    standaloneScalar: () => {
        const compiled = compiledOf(samples)
        assertStructurallySame(WebAssembly.Module.imports(compiled), [])
        const { max, sum, sign } = new WebAssembly.Instance(compiled, {}).exports
        assert(typeof max === 'function' && typeof sum === 'function' && typeof sign === 'function')
        assert(max(3, 7) === 7)
        assert(sum(-1, -1) === 0x1_ffff_fffen)
        assert(sign(-9n) === -1)
    },
    // Linear memory is the only service this fixture needs from its host.
    standaloneMemory: () => {
        const compiled = compiledOf(addressing)
        assertStructurallySame(WebAssembly.Module.imports(compiled), [
            { module: 'fjs:l0', name: 'memory', kind: 'memory' },
        ])
        const memory = new WebAssembly.Memory({ initial: 1 })
        const { stored32, copied } = new WebAssembly.Instance(compiled, { 'fjs:l0': { memory } }).exports
        assert(typeof stored32 === 'function' && typeof copied === 'function')
        assert(stored32(3, 0x1234_5678) === 0x1234_5678)
        assert(copied(5, 0x1234_5678_9abc_def0n) === 0x1234_5678_9abc_def0n)
    },
    // These defining interfaces are unrelated to Any and need no host.
    standaloneSealed: () => {
        const compiled = compiledOf(tagging)
        assertStructurallySame(WebAssembly.Module.imports(compiled), [])
        const { size } = new WebAssembly.Instance(compiled, {}).exports
        assert(typeof size === 'function')
        assert(size(42n) === 1)
        assert(size(43n) === 2)
    },
    // Exercise the lifetime-generated calls to the defining module's hooks.
    // The fixture's hooks are identity/no-op, not a resource accounting proof.
    standaloneCounted: () => {
        const compiled = compiledOf(assertOk(lifetime(counting)))
        assertStructurallySame(WebAssembly.Module.imports(compiled), [])
        const { small, keep, forget, size } = new WebAssembly.Instance(compiled, {}).exports
        assert(typeof small === 'function' && typeof keep === 'function'
            && typeof forget === 'function' && typeof size === 'function')
        assert(small() === 0n)
        assert(keep(0n) === 0n)
        assert(keep(43n) === 43n)
        assert(forget(43n) === 1)
        assert(size(0n) === 1)
        assert(size(43n) === 2)
    },
    // R1/R2: the provider defines the resource, rather than relying on
    // a consumer-only nominal interface. The raw ledger remains internal.
    definingResource: () => {
        const provider = compiledOf(assertOk(lifetime(definingLedger)))
        assertStructurallySame(WebAssembly.Module.exports(provider).map(e => e.name), ['open', 'peek', 'close', 'live'])
        for (const [client, name, expected, events] of /** @type {const} */ ([
            [holding, 'basic', 2, ['open 1', 'peek 1', 'peek 1', 'close 1']],
            [indirectHolding, 'run', 1, ['open 1', 'peek 1', 'close 1']],
        ])) {
            const memory = new WebAssembly.Memory({ initial: 1 })
            const exports = new WebAssembly.Instance(provider, { 'fjs:l0': { memory } }).exports
            const consumer = compiledOf(assertOk(lifetime(client)))
            const indirect = client === indirectHolding
            assertStructurallySame(WebAssembly.Module.imports(consumer), [
                ...['open', 'peek', 'close'].map(name => ({ module: 'test:token', name, kind: 'function' })),
                ...(indirect ? [
                    { module: 'test:token', name: 'table', kind: 'table' },
                    { module: 'test:token', name: 'table_base', kind: 'global' },
                ] : []),
            ])
            // The loader owns the table. Reserve a prefix to exercise relocation.
            const binding = indirect ? {
                ...exports,
                table: new WebAssembly.Table({ initial: 2, element: 'anyfunc' }),
                table_base: 1,
            } : exports
            const f = new WebAssembly.Instance(consumer, { 'test:token': binding }).exports[name]
            const { live } = exports
            assert(typeof f === 'function' && typeof live === 'function')
            assert(f() === expected)
            assert(live() === 0)
            assertStructurallySame(logOf(memory, ['open', 'peek', 'close']), events)
        }
    },
    // Both runtime-selected targets consume the same nominal owner.
    dynamicResource: () => {
        const provider = compiledOf(assertOk(lifetime(definingLedger)))
        const inlined = assertOk(inline(dynamicHolding))
        assert(!inlined.functions.some(([name]) => name === 'choose'))
        for (const client of [dynamicHolding, inlined]) {
            const consumer = compiledOf(assertOk(lifetime(client)))
            for (const choice of [0, 1]) {
                const memory = new WebAssembly.Memory({ initial: 1 })
                const exports = new WebAssembly.Instance(provider, { 'fjs:l0': { memory } }).exports
                const binding = {
                    ...exports,
                    table: new WebAssembly.Table({ initial: 3, element: 'anyfunc' }),
                    table_base: 1,
                }
                const { run } = new WebAssembly.Instance(consumer, { 'test:token': binding }).exports
                const { live } = exports
                assert(typeof run === 'function' && typeof live === 'function')
                assert(run(choice) === (choice === 0 ? 10 : 1))
                assert(live() === 0)
                assertStructurallySame(logOf(memory, ['open', 'peek', 'close']),
                    choice === 0 ? ['open 1', 'close 1'] : ['open 1', 'peek 1', 'close 1'])
            }
        }
    },
    // A linear resource of its own ABI, provided by another module that
    // imports only a memory and keeps its books there (I5). Each case makes
    // fresh instances, then reads the provider's log and table.
    standaloneResource: {
        imports: () => {
            const { consumer, provider } = resourceModules()
            assertStructurallySame(WebAssembly.Module.imports(provider), [
                { module: 'fjs:l0', name: 'memory', kind: 'memory' },
            ])
            assertStructurallySame(WebAssembly.Module.imports(consumer), ['open', 'peek', 'close'].map(name =>
                ({ module: 'test:token', name, kind: 'function' })))
        },
        // Borrowed twice, then moved through an own parameter, which closes it.
        basic: () => {
            const { f, books } = resourceCall('basic')
            assert(f() === 2)
            assertStructurallySame(books(), { events: ['open 1', 'peek 1', 'peek 1', 'close 1'], live: 0 })
        },
        // Moved through two own parameters.
        nested: () => {
            const { f, books } = resourceCall('nested')
            assert(f() === 1)
            assertStructurallySame(books(), { events: ['open 1', 'peek 1', 'close 1'], live: 0 })
        },
        // Each arm consumes the token, one through a call and one itself.
        branch: () => {
            const yes = resourceCall('branch')
            assert(yes.f(1) === 1)
            assertStructurallySame(yes.books(), { events: ['open 1', 'close 1'], live: 0 })
            const no = resourceCall('branch')
            assert(no.f(0) === 2)
            assertStructurallySame(no.books(), { events: ['open 1', 'close 1'], live: 0 })
        },
        // A token per turn, none for no turn.
        repeat: () => {
            const none = resourceCall('repeat')
            assert(none.f(0) === 0)
            assertStructurallySame(none.books(), { events: [], live: 0 })
            const three = resourceCall('repeat')
            assert(three.f(3) === 6)
            assertStructurallySame(three.books(), {
                events: ['open 1', 'peek 1', 'close 1', 'open 2', 'peek 2', 'close 2', 'open 3', 'peek 3', 'close 3'],
                live: 0,
            })
        },
        // The lifetime pass accepts a trap while a token is owned, and closes
        // nothing before it: the token stays live, and nothing recovers it.
        trapped: () => {
            const { f, books } = resourceCall('trapped')
            assert(thrown(() => f()) instanceof WebAssembly.RuntimeError)
            assertStructurallySame(books(), { events: ['open 1', 'peek 1'], live: 1 })
        },
    },
    // A counted value whose dup and drop are another module's functions,
    // which count it in its memory: real accounting through the hooks that
    // the lifetime pass writes, where `standaloneCounted`'s do nothing.
    standaloneAccounting: () => {
        const provider = compiledOf(counter)
        const consumer = compiledOf(assertOk(lifetime(sharing)))
        assertStructurallySame(WebAssembly.Module.imports(consumer), ['make', 'dup', 'drop', 'read'].map(name =>
            ({ module: 'test:cnt', name, kind: 'function' })))
        const memory = new WebAssembly.Memory({ initial: 1 })
        const { share } = new WebAssembly.Instance(consumer, { 'test:cnt': new WebAssembly.Instance(provider, { 'fjs:l0': { memory } }).exports }).exports
        assert(typeof share === 'function')
        assert(share() === 1)
        assertStructurallySame(logOf(memory, ['make', 'dup', 'drop', 'read']), ['make 1', 'dup 1', 'drop 1', 'read 1', 'drop 1'])
        // The count of value 1, back to 0.
        assert(new DataView(memory.buffer).getBigUint64(0x1008, true) === 0n)
    },
    // Two separately emitted modules, bound by the WASM ABI alone (I6, A):
    // the engine checks only the WASM types of what is bound.
    standaloneComposition: {
        // `samples` provides `max` to a consumer that declares it.
        binds: () => {
            const exports = new WebAssembly.Instance(compiledOf(samples), {}).exports
            const { f } = new WebAssembly.Instance(compiledOf(arithmetic('max')), { 'test:arithmetic': exports }).exports
            assert(typeof f === 'function')
            assert(f(2, 3) === 3)
        },
        // A missing provider, and a provider's `sum` of `u(32)`s where the
        // consumer declares one of `f64`s, are refused at instantiation.
        refused: () => {
            const consumer = compiledOf(arithmetic('sum'))
            const exports = new WebAssembly.Instance(compiledOf(samples), {}).exports
            assert(thrown(() => new WebAssembly.Instance(consumer, {})) instanceof TypeError)
            assert(thrown(() => new WebAssembly.Instance(consumer, { 'test:arithmetic': {} })) instanceof WebAssembly.LinkError)
            assert(thrown(() => new WebAssembly.Instance(consumer, { 'test:arithmetic': exports })) instanceof WebAssembly.LinkError)
        },
        // Ownership is not in the ABI: a `close` of the same WASM type that
        // closes nothing binds, and the token stays live.
        contract: () => {
            const memory = new WebAssembly.Memory({ initial: 1 })
            const { open, peek, live } = new WebAssembly.Instance(compiledOf(ledger), { 'fjs:l0': { memory } }).exports
            const { close } = new WebAssembly.Instance(compiledOf(ignoring), {}).exports
            const { basic } = new WebAssembly.Instance(compiledOf(assertOk(lifetime(holding))), { 'test:token': { open, peek, close } }).exports
            assert(typeof basic === 'function' && typeof live === 'function')
            assert(basic() === 2)
            assert(live() === 1)
        },
        // A module's constants are made by its `init`, which nothing calls
        // for the consumer: a read before it answers 0, not a refusal. And
        // the module exports no constant, so a consumer that imports one
        // cannot bind to it.
        init: () => {
            const compiled = compiledOf(based)
            assertStructurallySame(WebAssembly.Module.exports(compiled), [
                { name: 'scale', kind: 'function' },
                { name: 'init', kind: 'function' },
            ])
            const exports = new WebAssembly.Instance(compiled, {}).exports
            const { scale, init } = exports
            assert(typeof scale === 'function' && typeof init === 'function')
            assert(scale(1) === 1)
            init()
            assert(scale(1) === 43)
            const consumer = compiledOf(basing)
            assertStructurallySame(WebAssembly.Module.imports(consumer), [
                { module: 'test:based', name: 'scale', kind: 'function' },
                { module: 'test:based', name: 'base', kind: 'global' },
            ])
            assert(thrown(() => new WebAssembly.Instance(consumer, { 'test:based': exports })) instanceof WebAssembly.LinkError)
        },
    },
    // A guarded constant traps where it is read before `init` evaluates it, as JavaScript's temporal dead zone throws:
    // `readK` before `init`, and an `init` whose `j` calls `later`, which reads `k`. Once `init` runs, it reads as any.
    guarded: () => {
        const { readJ, readK, init } = new WebAssembly.Instance(compiledOf(guarded), {}).exports
        assert(typeof readJ === 'function' && typeof readK === 'function' && typeof init === 'function')
        assert(thrown(() => readK()) instanceof WebAssembly.RuntimeError)
        init()
        assert(readJ() === 1 && readK() === 2)
        /** @type {Module} */
        const early = { ...guarded, constants: (guarded.constants ?? []).map(([k, c]) => /** @type {const} */ ([k, k === 'j' ? { ...c, value: call_ref(constant('self', 'd'), []) } : c])) }
        const second = new WebAssembly.Instance(compiledOf(early), {}).exports
        assert(typeof second.init === 'function')
        assert(thrown(() => /** @type {() => void} */ (second.init)()) instanceof WebAssembly.RuntimeError)
    },
    samples: () => run(samples, twins, inputs),
    corners: () => run(corners, twins, inputs),
    // The bit operators and a float's bits, on the edges of their types.
    bits: () => run(bits, twins, inputs),
    // L0's Memory on the memory that either host makes, NaNVM's too: a load reads what a store wrote, of each width,
    // the low byte first, at an offset that is not aligned too, in a page that each call grows for itself, a copy over
    // half of its own bytes writes them as they were, and `grow` adds pages up to the most that an address reaches.
    addressing: () => run(addressing, twins, inputs),
    // A local that a comparison narrows is read in the narrower word: an i64 that fits 32 bits is wrapped.
    narrowing: () => run(narrowing, twins, inputs),
    unknown: () => run(unknown, twins, inputs),
    loops: () => run(loops, twins, inputs),
    records: () => run(records, twins, inputs),
    constants: () => run(constants, twins, inputs),
    literals: () => run(literals, twins, inputs),
    arrays: () => run(arrays, twins, inputs),
    // `Functions.call` applies an existing function value to a sealed args array.
    call: () => {
        /** @type {Module} */
        const m = {
            imports: l0,
            functions: [['apply', fn([['f', func], ['args', array]], any, (f, args) => call('Functions', 'call', [f, args]))]],
            exports: ['apply'],
        }
        const id = (/** @type {unknown} */ x) => x
        const pair = (/** @type {unknown} */ a, /** @type {unknown} */ b) => [a, b]
        run(m, {
            apply: ([f, args]) => ({ any: /** @type {(...xs: unknown[]) => unknown} */ (held(f))(.../** @type {unknown[]} */ (held(args))) }),
        }, {
            apply: [
                [{ any: id }, { any: [1] }],
                [{ any: pair }, { any: ['a', 'b'] }],
            ],
        })
    },
    // A `call_ref` of a `code` value computes what a direct call of that function computes.
    code: () => {
        const bin = code([['borrow', f64], ['borrow', f64]], f64)
        /** @type {Module} */
        const m = {
            imports: [],
            functions: [
                ['sum', fn([['a', f64], ['b', f64]], f64, (a, b) => add(a, b))],
                ['apply', fn([['c', bin], ['a', f64], ['b', f64]], f64, (c, a, b) => call_ref(c, [a, b]))],
                ['f', fn([['a', f64], ['b', f64]], f64, (a, b) => call('self', 'apply', [codeOf('sum'), a, b]))],
            ],
            exports: ['f'],
        }
        /** @type {_Twin} */
        const twin = ([a, b]) => num(a) + num(b)
        run(m, { f: twin }, { f: product([edges(['f64']), edges(['f64'])]) })
        // With no hosted interface the emitter owns its table, including
        // its active element segment. No table or table_base import is needed.
        const compiled = compiledOf(m)
        assertStructurallySame(WebAssembly.Module.imports(compiled), [])
        const { f } = new WebAssembly.Instance(compiled, {}).exports
        assert(typeof f === 'function')
        assert(f(2, 3) === 5)
        assert(f(-2.5, 1) === -1.5)
    },
    // An array that a call is given is answered as itself: a copy of it, though its items agree, is another value.
    given: () => {
        const item = call('Containers', 'item', [get('v'), n(0n)])
        /** @type {Module} */
        const copied = {
            imports: l0,
            functions: [['copied', fn([['v', array]], container, seal(push(begin(n(1n)), item)))]],
            exports: ['copied'],
        }
        const v = /** @type {const} */ (['x'])
        const rows = /** @type {const} */ ({ copied: [[{ any: v }]] })
        run(copied, { copied: () => ({ any: ['x'] }) }, rows)
        /** @type {unknown} */
        let refused = null
        try { run(copied, { copied: ([x]) => ({ any: held(x) }) }, rows) } catch (e) { refused = e }
        assert(refused !== null, 'a copy of the given array is refused')
    },
}
