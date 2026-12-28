/**
 * What `parallel` and `reach` answer (c-backend.md, slice c5): the first
 * argument is the file to write them to, the second how many tasks there
 * are, and the third names one that throws, if any. The answers are of each shape that one may have: numbers,
 * strings and bigints within a word and past it, arrays and objects, with
 * blocks that two answers share, that one names twice and that were there
 * before the tasks, and blocks as large as a page of the heap and larger.
 * They are written as text, so that Node and the C build, in however many copies
 * of its process, must write the same. The last answers are reference maps
 * that the tasks made, each with keys that its task made too, which the
 * map must still find: a copy answers no such map, so the program's own
 * process does those tasks.
 *
 * @module
 *
 * @import { NodeProgram } from '../../../effects/node/types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 */

import { errorExit, parallel, reach, writeUtf8File } from '../../../effects/node/module.f.js'
import { errorMessage, history, historyStep, pureOk, resultStep, step } from '../../../effects/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { fold } from '../../../types/list/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'

/** A value's text, each item in its place. @type {(x: any) => string} */
const text = x => x === undefined ? 'undefined'
    : x === null ? 'null'
    : typeof x === 'bigint' ? `${x}n`
    : typeof x === 'number' ? Object.is(x, -0) ? '-0' : `${x}`
    : typeof x === 'string' ? `'${x}'`
    : typeof x === 'boolean' ? `${x}`
    : x instanceof Array ? `[${x.map(text).join(',')}]`
    : `{${Object.entries(x).map(([k, v]) => `${k}:${text(v)}`).join(',')}}`

/** Work that takes a while, so that each process gets some of the tasks: the sum of the numbers below `n`. @type {(n: number) => number} */
const sum = n => fold(/** @type {(i: number) => (acc: number) => number} */ (i => acc => acc + i))(0)(generate(n, i => i))

/** An answer of the task `k`, which may name `old`, a value made before the tasks. @type {(old: readonly unknown[], broken: number) => (k: number) => unknown} */
const answer = (old, broken) => k => {
    if (k === broken) { throw `the task ${k}` }
    const own = /** @type {const} */ ([k, `task ${k} of them`, -(1n << BigInt(k))])
    const kind = k % 13
    return kind === 0 ? k + 0.5
        : kind === 1 ? `s${k}`
        : kind === 2 ? `a string that a word does not hold, ${k}, ä€😀\ud800`
        : kind === 3 ? BigInt(k) - 7n
        : kind === 4 ? 3n ** BigInt(100 + k)
        : kind === 5 ? undefined
        : kind === 6 ? [null, true, false, NaN, -0, Infinity, undefined, '', []]
        : kind === 7 ? { sum: sum(k * 300), own, again: [own, [own]], old }
        : kind === 8 ? old
        : kind === 9 ? [old[1], old[2], [old]]
        : kind === 10 ? generate(9_000 + k, i => i % 7 === 0 ? `item ${i} of the task ${k}` : i)
        : kind === 11 ? 'xyz'.repeat(30_000 + k)
        : generate(200, i => generate(i % 5, j => [i, j]))
}

/** The tasks that the task `k` below `n` leads to: a tree of all but each fifth, with ways back up and to itself. @type {(n: number) => (k: number) => readonly number[]} */
const next = n => k => [2 * k + 1, 2 * k + 2, k >> 1, k].filter(j => j < n && j % 5 !== 4)

/** Whether the parts of an answer that are one are one still. @type {(x: any) => string} */
const shares = x => `${x.own === x.again[0]} ${x.own === x.again[1][0]}`

/**
 * A reference map that the task `k` made, of keys that it made and one
 * made before the tasks, and its keys. A map keeps only its first key
 * where every address leads, so it has many.
 *
 * @type {(old: readonly unknown[]) => (k: number) => readonly [RefMap, readonly (readonly unknown[])[]]}
 */
const mapped = old => k => {
    /** @type {readonly (readonly unknown[])[]} */
    const keys = [...generate(40, i => [k, i]), old]
    return [keys.reduce((/** @type {RefMap} */ map, key, i) => map(key, `${i} of the task ${k}`)[1], empty), keys]
}

/** What a map of {@link mapped} has for its keys. @type {(x: readonly [RefMap, readonly (readonly unknown[])[]]) => string} */
const found = ([map, keys]) => keys.map(key => text(map(key)[0])).join()

/** @type {NodeProgram} */
export const main = ({ args }) => {
    const [file, count] = args
    const n = Number(count)
    const old = /** @type {const} */ ([`made before ${n} tasks`, { a: 1n << 200n }, 2n ** 70n])
    const f = answer(old, args.length > 2 ? Number(args[2]) : -1)
    const every = history(parallel(f, n))
    const met = historyStep(every, () => reach(k => [f(k), next(n)(k)], [0], n))
    const none = historyStep(met, () => reach(k => [f(k), []], [], n))
    const maps = historyStep(none, () => parallel(mapped(old), 8))
    const shown = step(maps, ([ms, xs, ys, zs]) => writeUtf8File(file, [
        zs.map((x, k) => `${k}: ${text(x)}`).join('\n'),
        ys.map((x, k) => `${k}: ${text(x)}`).join('\n'),
        text(xs),
        zs.filter((_, k) => k % 13 === 7).map(shares).join(),
        // the values made before the tasks are the same ones
        zs.filter((_, k) => k % 13 === 8).every(x => x === old),
        // a map that a task made finds the keys that the task made
        ms.map(found).join(),
    ].join('\n')))
    return resultStep(shown, ([tag, e]) => tag === 'ok' ? pureOk(0) : errorExit(errorMessage(e)))
}
