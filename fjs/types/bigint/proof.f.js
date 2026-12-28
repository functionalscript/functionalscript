/**
 * @import { Commands } from '../../effects/types.ts'
 * @import { Sandbox } from '../../effects/common/types.ts'
 * @import { MemOperationMap } from '../../effects/mock/types.ts'
 * @import { DemoState } from './types.ts'
 */

import { demo, parseSize, work } from './demo.f.js'
import { partialRun, run } from '../../effects/mock/module.f.js'
import { runPure } from '../../effects/module.f.js'
import { error, ok, unwrap } from '../result/module.f.js'
import { htmlToString } from '../../media/html/module.f.js'
import {
    sum,
    abs,
    sign,
    serialize,
    log2,
    bitLength,
    mask,
    combination,
    factorial,
    xor,
    addition,
    multiple,
    product,
    divUp,
    roundUp,
    divUp8,
    roundUp8
} from './module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../asserts/module.f.js'
import { min } from '../function/compare/module.f.js'
import { nameOf } from '../object/name/module.f.js'

/**
 * The candidates the demo page compares, in the order it renders them.
 *
 * Stated here rather than imported, so that adding one to `demo.f.mjs` without
 * deciding what the page owes a reader about it is a failing proof rather than
 * a silent extra row.
 */
const candidateNames = [
    'log2',
    'clz32Log2',
    'oldLog2',
    'stringLog2',
    'stringHexLog2',
    'string32Log2',
    'mathLog2',
]

/** @type {(v: bigint) => bigint} */
const oldLog2 = v => {
    if (v <= 0n) { return -1n }
    let result = 0n
    let i = 1n
    while (true) {
        const n = v >> i
        if (n === 0n) {
            // overshot
            break
        }
        v = n
        result += i
        i <<= 1n // multiple by two
    }
    // We know that `v` is not 0 so it doesn't make sense to check `n` when `i` is 0.
    // Because of this, We check if `i` is greater than 1 before we divide it by 2.
    while (i !== 1n) {
        i >>= 1n
        const n = v >> i
        if (n !== 0n) {
            result += i
            v = n
        }
    }
    return result
}

/** @type {(v: bigint) => bigint} */
const strBinLog2 = v => BigInt(v.toString(2).length) - 1n

/** @type {(v: bigint) => bigint} */
const strHexLog2 = v => {
    const len = (BigInt(v.toString(16).length) - 1n) << 2n
    return len + 31n - BigInt(Math.clz32(Number(v >> len)))
}

/** @type {(v: bigint) => bigint} */
const str32Log2 = v => {
    const len = (BigInt(v.toString(32).length) - 1n) * 5n
    return len + 31n - BigInt(Math.clz32(Number(v >> len)))
}

/** @type {(v: bigint) => bigint} */
export const clz32Log2 = v => {
    if (v <= 0n) { return -1n }
    let result = 31n
    let i = 32n
    while (true) {
        const n = v >> i
        if (n === 0n) {
            // overshot
            break
        }
        v = n
        result += i
        i <<= 1n
    }
    // We know that `v` is not 0 so it doesn't make sense to check `n` when `i` is 0.
    // Because of this, We check if `i` is greater than 32 before we divide it by 2.
    while (i !== 32n) {
        i >>= 1n
        const n = v >> i
        if (n !== 0n) {
            result += i
            v = n
        }
    }
    return result - BigInt(Math.clz32(Number(v)))
}

/** @type {(v: bigint) => bigint} */
const m1023log2 = v => {
    if (v <= 0n) { return -1n }

    //
    // 1. Fast Doubling.
    //

    let result = -1n
    // `bigints` higher than 2**1023 may lead to `Inf` during conversion to `number`.
    // For example: `Number((1n << 1024n) - (1n << 970n)) === Inf`.
    let i = 1_023n
    while (true) {
        const n = v >> i
        if (n === 0n) {
            // overshot
            break
        }
        v = n
        result += i
        i <<= 1n
    }

    //
    // 2. Binary Search.
    //

    // We know that `v` is not 0 so it doesn't make sense to check `n` when `i` is 0.
    // Because of this, We check if `i` is greater than 1023 before we divide it by 2.
    while (i !== 1_023n) {
        i >>= 1n
        const n = v >> i
        if (n !== 0n) {
            result += i
            v = n
        }
    }

    //
    // 3. Remainder Phase.
    //

    // We know that `v` is less than `1n << 1023` so we can calculate a remainder using
    // `Math.log2`.
    const rem = BigInt(Math.log2(Number(v)) | 0)
    // (v >> rem) is either `0` or `1`, and it's used as a correction for
    // Math.log2 rounding.
    return result + rem + (v >> rem)
}

/** @type {(f: (_: bigint) => bigint) => () => void} */
const benchmark = f => () => {
    let e = 1_048_575n
    let c = 1n << e
    for (let i = 0n; i < 1_100; i += 1n) {
        {
            const x = f(c)
            assertEq(x, e)
        }
        {
            const x = f(c - 1n)
            assertEq(x, e - 1n, [e, x])
        }
        c >>= 1n
        e -= 1n
    }
}


/** @type {(f: (_: bigint) => bigint) => () => void} */
const benchmarkSmall = f => () => {
    let e = 2_000n
    let c = 1n << e
    do {
        {
            const x = f(c)
            assertEq(x, e, [e, x])
        }
        for (let j = 1n; j < min(c >> 1n)(1_000n); j += 1n) {
            const x = f(c - j)
            assertEq(x, e - 1n, [j, e, x])
        }
        c >>= 1n
        e -= 1n
    } while (c !== 0n)
}

export const proof = /** @type {const} */ ({
    example: () => {
        const total = sum([1n, 2n, 3n]) // 6n
        assertEq(total, 6n)

        const absoluteValue = abs(-42n) // 42n
        assertEq(absoluteValue, 42n)

        const logValue = log2(8n) // 3n
        assertEq(logValue, 3n)

        const bitCount = bitLength(255n) // 8n
        assertEq(bitCount, 8n)

        const bitmask = mask(5n) // 31n
        assertEq(bitmask, 31n, benchmark)

        const m = min(3n)(13n) // 3n
        assertEq(m, 3n)

        const c = combination(3n, 2n, 1n) // 60n
        assertEq(c, 60n)
    },
    benchmark: () => {
        const list = {
            // strBinLog2,
            // strHexLog2,
            str32Log2,
            // oldLog2,
            // clz32Log2,
            // m1023log2,
            log2,
        }
        const transform = (/** @type {(f: (_: bigint) => bigint) => () => void} */ b) =>
            Object.fromEntries(Object.entries(list).map(([k, f]) => [k, b(f)]))
        return {
            big: transform(benchmark),
            small: transform(benchmarkSmall),
        }
    },
    mask: () => {
        const result = mask(3n) // 7n
        assertEq(result, 7n)
    },
    sum: () => {
        const result = sum([2n, 3n, 4n, 5n])
        assertEq(result, 14n)
    },
    addition: () => {
        const result = addition(3n)(4n)
        assertEq(result, 7n)
    },
    abs: [
        () => {
            const result = abs(10n)
            assertEq(result, 10n)
        },
        () => {
            const result = abs(-10n)
            assertEq(result, 10n)
        }
    ],
    sign: () => {
        assertEq(sign(-10n), -1)
        assertEq(sign(0n), 0)
        assertEq(sign(10n), 1)
    },
    serialize: [
        () => {
            const result = serialize(0n)
            assertEq(result, '0n')
        },
        () => {
            const result = serialize(123_456_789_012_345_678_901_234_567_890n)
            assertEq(result, '123456789012345678901234567890n')
        },
        () => {
            const result = serialize(-55_555n)
            assertEq(result, '-55555n')
        },
    ],
    log2: [
        () => {
            const result = log2(-3n)
            assertEq(result, -1n)
        },
        () => {
            const result = log2(0n)
            assertEq(result, -1n)
        },
        () => {
            const result = log2(1n)
            assertEq(result, 0n)
        },
        () => {
            const result = log2(2n)
            assertEq(result, 1n)
        },
        () => {
            const result = log2(3n)
            assertEq(result, 1n)
        },
        () => {
            const result = log2(4n)
            assertEq(result, 2n)
        },
        () => {
            const result = log2(7n)
            assertEq(result, 2n)
        },
        () => {
            const result = log2(8n)
            assertEq(result, 3n)
        },
        () => {
            const result = log2(15n)
            assertEq(result, 3n)
        },
        () => {
            const result = log2(16n)
            assertEq(result, 4n)
        },
        () => {
            // max for Bun (131_072 Bytes)
            const v = 1_048_575n
            const result = log2(1n << v)
            assertEq(result, v)
        },
        () => {
            const v = 0x1_8945n
            const result = log2(v)
            assertEq(result, 16n)
        },
        () => {
            // around the powers where the search starts, and one that takes several of its steps
            // the last is short enough for SpiderMonkey, whose sum of 2 ** 20 bits is one digit too long
            for (const v of /** @type {const} */ ([1_023n, 1_024n, 1_025n, 16_383n, 16_384n, 16_385n, 21_845n, 1_048_510n])) {
                const p = 1n << v
                assertEq(log2(p - 1n), v - 1n)
                assertEq(log2(p), v)
                assertEq(log2(p + 1n), v)
            }
        },
    ],
    toString2: () => {
        // max for Bun (131_072 Bytes)
        const v = 1_048_575n
        const result = (1n << v).toString(2).length - 1
        assertEq(result, 1_048_575)
    },
    minus: () => {
        let i = 0n
        while (i < 1_048_575n) {
            const s = -i
            assertEq(i, -s, [i, s])
            i += 1n
        }
    },
    not: () => {
        let i = 0n
        while (i < 1_048_575n) {
            const s = ~i
            assertEq(i, ~s, [i, s])
            i += 1n
        }
    },
    bitLen: {
        0: () => {
            const s = bitLength(0n)
            assertEq(s, 0n)
        },
        m: () => {
            let i = 0n
            while (i < 10_000n) {
                const s = bitLength(1n << i)
                assertEq(s, i + 1n, [s, i])
                i += 1n
            }
        },
        big: () => {
            const s = bitLength(1n << 1_000_000n)
            assertEq(s, 1_000_001n)
        },
        neg: [
            () => {
                const s = bitLength(-1n)
                assertEq(s, 1n)
            },
            () => {
                const s = bitLength(-2n)
                assertEq(s, 2n)
            },
            () => {
                const s = bitLength(-3n)
                assertEq(s, 2n)
            },
            () => {
                const s = bitLength(-4n)
                assertEq(s, 3n)
            },
        ]
    },
    factorial: () => {
        assertEq(factorial(0n), 1n)
        assertEq(factorial(1n), 1n)
        {
            const r = factorial(3n)
            assertEq(r, 6n)
        }
        {
            const r = factorial(5n)
            assertEq(r, 120n)
        }
    },
    combination: () => {
        assertEq(combination(), 1n)
        assertEq(combination(3n), 1n)
        assertEq(combination(2n, 0n), 1n)
        const r = combination(2n, 3n)
        assert(r === 120n / (2n * 6n), r)
    },
    combination50x50: () => {
        {
            const r = combination(1n, 1n)
            assertEq(r, 2n)
        }
        {
            const r = combination(2n, 2n)
            assertEq(r, 6n)
        }
        {
            const r = combination(3n, 3n)
            assertEq(r, 20n)
        }
        {
            const r = combination(4n, 4n)
            assertEq(r, 70n)
        }
    },
    combination3: () => {
        const r = combination(2n, 3n, 4n, 2n)
        // 2! * 3! * 4! * 2! : 2! * 2! * 3!
        // 2+3+4+2 = 5*6*7*8*9*10*11
        // e = 5 * 6 * 7 * 8 * 9 * 10 * 11 / (2n * 2n * 6n) =
        // e = 5     * 7 * 2 * 9 * 10 * 11 = 69300
        assertEq(r, 69_300n)
    },
    divUp: () => {
        assertEq(divUp(8n)(0b1000n), 1n)
        assertEq(divUp(8n)(0b1111n), 2n)
    },
    roundUp: () => {
        assertEq(roundUp(8n)(0b1000n), 0b1000n)
        assertEq(roundUp(8n)(0b1111n), 0b10000n)
        assertEq(roundUp(8n)(3n), 8n)
    },
    divUp8: () => {
        assertEq(divUp8(0n), 0n)
        assertEq(divUp8(1n), 1n)
        assertEq(divUp8(0b1000n), 1n)
        assertEq(divUp8(8n), 1n)
        assertEq(divUp8(9n), 2n)
        assertEq(divUp8(0b1111n), 2n)
    },
    roundUp8: () => {
        assertEq(roundUp8(0n), 0n)
        assertEq(roundUp8(1n), 8n)
        assertEq(roundUp8(3n), 8n)
        assertEq(roundUp8(0b1000n), 0b1000n)
        assertEq(roundUp8(8n), 8n)
        assertEq(roundUp8(9n), 16n)
        assertEq(roundUp8(0b1111n), 0b10000n)
    },
    xor: () => {
        assertEq(xor(5n)(3n), 6n)
        assertEq(xor(0n)(15n), 15n)
        assertEq(xor(0xFFn)(0xF0n), 0x0Fn)
    },
    multiple: () => {
        assertEq(multiple(3n)(4n), 12n)
        assertEq(multiple(0n)(100n), 0n)
    },
    product: () => {
        assertEq(product([1n, 2n, 3n, 4n]), 24n)
        assertEq(product([5n, 6n]), 30n)
    },
    demo: {
        /**
         * **Every candidate the demo compares, in its order.** The list is
         * written out rather than read from `demo.f.mjs`, so that adding a
         * candidate without deciding what the page should say about it fails
         * here instead of passing silently.
         */
        candidateNames: () => {
            const handlers = /** @type {MemOperationMap<Sandbox, null>} */ ({
                sandbox: f => state => [state, ok({ result: ok(f()), duration: 0 })],
            })
            const [, r] = run(handlers)(null)(
                demo.update({ ...demo.init, size: '32' })({ kind: 'click', name: 'run' }))
            assertStructurallySame(unwrap(r).rows.map(nameOf), candidateNames)
        },
        /**
         * **The comparison is `log2`'s own answer, checked.** A benchmark that
         * only measures rewards an implementation that returns nothing, so the
         * work asserts every answer and throws on a wrong one — which is also
         * how a wrong implementation reports itself on the page.
         */
        workChecksItsAnswers: () => { work(8n)(log2) },
        /**
         * **A wrong implementation is caught by the work rather than timed by
         * it**, and the work asks two questions per step, so both have to be
         * reachable. One answer that is wrong everywhere only ever reaches the
         * first; the second needs a candidate that is right about a power of
         * two and wrong about the number below it. `log2(v + 1n)` is exactly
         * that: right on `2**e`, whose successor has the same floor, and one
         * too high on `2**e - 1`, whose successor does not.
         */
        throw: {
            wrongAtThePowerOfTwo: () => { work(8n)(() => 0n) },
            wrongJustBelowIt: () => { work(8n)(v => log2(v + 1n)) },
        },
        /**
         * **The measurement is an effect, and the demo absorbs its refusal.**
         * A runtime that does not implement `sandbox` answers `notImplemented`
         * through the demo's own channel, and the demo has to turn that into a
         * row — its error channel is `never`. `partialRun` over a vocabulary
         * with no handler is exactly that runtime.
         */
        absorbsARefusal: () => {
            const decline = partialRun(/** @type {Commands<Sandbox>} */ (['sandbox']))({})
            const [, r] = decline(null)(demo.update(demo.init)({ kind: 'click', name: 'run' }))
            const rows = unwrap(r).rows
            assertEq(rows.length, candidateNames.length)
            for (const row of rows) { assertEq(row.outcome, 'not available here') }
        },
        /**
         * **A row is a measurement when the runtime has a clock.** The virtual
         * `sandbox` is a pass-through: the thunk answers the `SandboxResult`
         * itself, so a proof states the duration rather than reading one.
         */
        measures: () => {
            /** @type {MemOperationMap<Sandbox, null>} */
            const handlers = {
                sandbox: f => state => [state, ok({ result: ok(f()), duration: 7 })],
            }
            const timed = run(handlers)
            // A small exponent, not `demo.init`'s: what is proven is that a row
            // carries the runtime's duration, and eight candidates at 20000
            // would spend half a second of the suite's time saying so.
            const small = { ...demo.init, size: '64' }
            const [, r] = timed(null)(demo.update(small)({ kind: 'click', name: 'run' }))
            const rows = unwrap(r).rows
            assertStructurallySame(
                rows.map(row => [nameOf(row), row.outcome]),
                candidateNames.map(name => [name, 7]))
        },
        /**
         * **Digits, and at least one.** `BigInt` would take whitespace, a
         * sign and `0x`, and none of those is what a field labelled with an
         * exponent means — so the check is what makes the conversion safe,
         * there being no `try` in FunctionalScript and no regular expressions
         * in this repository.
         */
        // Restoring a long input leaves the benchmark idle; an explicit Run
        // still checks every candidate beyond Number's exponent range.
        restoredLongInputRunsOnDemand: () => {
            const sharing = assertNotNullish(demo.sharing)
            const restored = sharing.restore({ size: '4096' })
            assertEq(sharing.read(restored).size, '4096')
            assertEq(restored.kind, 'idle')
            assertStructurallySame(restored.rows, [])
            assertEq(unwrap(assertNotNullish(runPure(demo.update(restored)({ kind: 'start' }))[0])), restored)
            const timed = run(/** @type {MemOperationMap<Sandbox, null>} */ ({
                sandbox: f => state => [state, ok({ result: ok(f()), duration: 7 })],
            }))
            const [, result] = timed(null)(demo.update(restored)({ kind: 'click', name: 'run' }))
            assertStructurallySame(unwrap(result).rows.map(row => [nameOf(row), row.outcome]), candidateNames.map(name => [name, 7]))
        },
        parseSize: () => {
            assertEq(parseSize('20000'), 20_000n)
            assertEq(parseSize('1'), 1n)
            assertEq(parseSize(''), null)
            assertEq(parseSize('0'), null)
            assertEq(parseSize(' 12'), null)
            assertEq(parseSize('-12'), null)
            assertEq(parseSize('0x10'), null)
            assertEq(parseSize('1e3'), null)
            assertEq(parseSize('12.5'), null)
        },
        // Typing changes what will be measured, and measures nothing yet.
        typingSetsTheSize: () => {
            const next = unwrap(assertNotNullish(
                runPure(demo.update(demo.init)({ kind: 'input', name: 'size', value: '99' }))[0],
                'expected a pure state'))
            assertEq(next.size, '99')
            assertEq(next.kind, 'idle')
            assertStructurallySame(next.rows, [])
        },
        /**
         * **And it clears what was measured.** A table left beside a field the
         * reader has just changed reads as that field's result — 20000's
         * timings under a box saying 40000 — which is a plausible wrong answer
         * rather than a missing one. Nothing has been measured for what the
         * field now says, so the section shows nothing.
         */
        typingClearsAStaleResult: () => {
            /** @type {DemoState} */
            const measured = {
                kind: 'done',
                size: '20000',
                rows: [{ name: 'log2', outcome: 21.3 }],
                note: null,
            }
            const next = unwrap(assertNotNullish(
                runPure(demo.update(measured)({ kind: 'input', name: 'size', value: '40000' }))[0],
                'expected a pure state'))
            assertEq(next.size, '40000')
            assertEq(next.kind, 'idle')
            assertStructurallySame(next.rows, [])
            const html = htmlToString(demo.view(next))
            assert(!html.includes('21.3'), html)
            assert(html.includes('value="40000"'), html)
        },
        // A refusal is cleared the same way, so a corrected value shows no
        // complaint about the one before it.
        typingClearsAStaleRefusal: () => {
            const next = unwrap(assertNotNullish(
                runPure(demo.update({ ...demo.init, kind: 'done', note: 'a whole number, please' })(
                    { kind: 'input', name: 'size', value: '900' }))[0],
                'expected a pure state'))
            assertEq(next.note, null)
            assert(!htmlToString(demo.view(next)).includes('whole number'),
                htmlToString(demo.view(next)))
        },
        /**
         * **What the reader typed is theirs to see and fix.** Both refusals
         * are absorbed into the state and rendered, because a demo's error
         * channel is `never`.
         */
        refuses: () => {
            /** @type {(size: string) => string | null} */
            const noteFor = size => unwrap(assertNotNullish(
                runPure(demo.update({ ...demo.init, size })({ kind: 'click', name: 'run' }))[0],
                'expected a pure state')).note
            assertEq(noteFor('twenty'), 'a whole number, please')
            assertEq(noteFor(''), 'a whole number, please')
            // **A number the engine can hold is measured, however large.**
            // It answers a `Do` — the sandbox it is about to ask for — where a
            // refusal answers a state directly, so an empty `runPure` is the
            // assertion that it got past the guard. There is no upper bound
            // left to test here: the ceiling is the engine's, and asking it is
            // an effect, which `tooBigForTheEngine` covers instead.
            assertEq(
                runPure(demo.update({ ...demo.init, size: '999999999' })({ kind: 'click', name: 'run' })).length,
                0)
        },
        /**
         * **The ceiling belongs to the engine, so the demo asks rather than
         * consults a constant.** How large a `bigint` may be is
         * implementation-defined and the implementations disagree — the same
         * V8 refused above `2**1073741759` in one Chrome and `2**1073741823`
         * in one Node — so the page attempts the shift and reads what came
         * back. A `sandbox` whose inner result is an error is the engine
         * saying no, and the answer is a note with no rows: nothing was
         * measured, and seven rows of "wrong answer" would say the candidates
         * were at fault.
         */
        tooBigForTheEngine: () => {
            const refuses = run(/** @type {MemOperationMap<Sandbox, null>} */ ({
                sandbox: f => state => [state, ok({ result: error(f), duration: 0 })],
            }))
            const [, r] = refuses(null)(
                demo.update({ ...demo.init, size: '999999999' })({ kind: 'click', name: 'run' }))
            const next = unwrap(r)
            assertStructurallySame(next.rows, [])
            assert(
                (next.note ?? '').endsWith('larger than a bigint this engine can hold'),
                String(next.note))
        },
        /**
         * **A long wait is announced before it is waited through.** `wait` is
         * read from the state the demo is about to be handed, so the words
         * reach the reader with the busy flag rather than after it clears.
         * Below a minute there is nothing unusual to say and it answers
         * `null`, which is what leaves the runtime's general word alone.
         */
        wait: () => {
            const at = (/** @type {string} */ size) =>
                assertNotNullish(demo.wait, 'the demo names a wait')({ ...demo.init, size })
            assertEq(at('20000'), null)
            assertEq(at('twenty'), null)
            assertEq(at('300000'), 'about 2 minutes')
            assertEq(at('220000'), 'about a minute')
            assertEq(at('3000000'), 'about 3 hours')
            assertEq(at('10000000'), 'about 2 days')
            assertEq(at('999999999'), 'about 42 years')
        },
        /**
         * **A candidate that throws is a row, not a failure of the demo.**
         * `sandbox` catches what the work threw, so the runtime answers
         * successfully with a failed inner result — the one outcome between
         * "the page cannot measure" and "here is a time", and the only one
         * that says the implementation is wrong rather than absent.
         */
        aWrongAnswerIsARow: () => {
            // **The count is the state**, because the first `sandbox` of a run
            // is not a candidate: it is the shift that asks the engine whether
            // the number exists at all. Failing that one is a different
            // outcome — see `tooBigForTheEngine` — so it has to succeed here
            // for the candidates to be reached.
            const threw = run(/** @type {MemOperationMap<Sandbox, number>} */ ({
                sandbox: f => n => [n + 1, ok({ result: n === 0 ? ok(f()) : error(f), duration: 0 })],
            }))
            // A small exponent: seven candidates all throwing is the point, and
            // `demo.init`'s 20000 would spend half a second making it.
            const [, r] = threw(0)(
                demo.update({ ...demo.init, size: '64' })({ kind: 'click', name: 'run' }))
            const rows = unwrap(r).rows
            assertStructurallySame(rows.map(({ outcome }) => outcome),
                candidateNames.map(() => 'wrong answer'))
            // And a row with a note renders the note where its time would be.
            const html = htmlToString(demo.view({ ...demo.init, kind: 'done', rows }))
            assert(html.includes('wrong answer'), html)
            assert(!html.includes('ms'), html)
        },
        // A refusal to measure is rendered as itself, not as an empty table.
        aNoteIsRendered: () => {
            const html = htmlToString(demo.view(
                { ...demo.init, kind: 'done', note: 'a whole number, please' }))
            assert(html.includes('a whole number, please'), html)
            assert(!html.includes('<pre>'), html)
        },
        // Only the named button starts a run; anything else leaves the state.
        onlyRunStarts: () => {
            assertEq(unwrap(assertNotNullish(
                runPure(demo.update(demo.init)({ kind: 'click', name: 'other' }))[0],
                'expected a pure state')), demo.init)
            assertEq(unwrap(assertNotNullish(
                runPure(demo.update(demo.init)({ kind: 'start' }))[0],
                'expected a pure state')), demo.init)
        },
        // Before a run there is a control and no table; after one, both. The
        // field shows what will be measured, which is the default until typed.
        view: () => {
            const idle = htmlToString(demo.view(demo.init))
            assert(idle.includes('name="run"'), idle)
            assert(idle.includes('name="size"'), idle)
            assert(idle.includes('value="20000"'), idle)
            assert(!idle.includes('<pre>'), idle)
            assert(idle.includes('highest set bit of a bigint'), idle)
            const done = htmlToString(demo.view({
                kind: 'done',
                size: '20000',
                rows: [{ name: 'log2', outcome: 1.25 }],
                note: null,
            }))
            assert(done.includes('log2'), done)
            assert(done.includes('1.3 ms'), done)
            assert(done.includes('<pre data-code="">'), done)
            assert(!done.includes('data-copy='), done)
        },
    },
})
