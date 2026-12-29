/**
 * What `sandbox`, `catch`, `spawn` and `childWait` answer (c-backend.md,
 * slice c5), as text on `stdout`, which Node and the C build must write the
 * same. The functions that `sandbox` and `catch` call throw while other
 * steps of the run wait with values of their own: the ones after them read
 * those values, so that a throw that took them away would show. More
 * functions throw than the heap has roots, so that one that a throw left
 * behind would show too.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { NodeOp, NodeProgram } from '../../../effects/node/types.ts'
 */

import { allOk, catch_, childWait, exitStep, log, sandbox, spawn } from '../../../effects/node/module.f.js'
import { errorMessage, foldStep, history, historyStep, mapStep, pureOk, resultStep, step } from '../../../effects/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'

/** A value's text, each item in its place. @type {(x: any) => string} */
const text = x => x === undefined ? 'undefined'
    : x === null ? 'null'
    : typeof x === 'bigint' ? `${x}n`
    : typeof x === 'string' ? `'${x}'`
    : typeof x !== 'object' ? `${x}`
    : x instanceof Array ? `[${x.map(text).join(',')}]`
    : `{${Object.entries(x).map(([k, v]) => `${k}:${text(v)}`).join(',')}}`

/** @type {(deep: number, x: unknown) => number} */
const thrower = (deep, x) => {
    if (deep === 0) { throw x }
    return 1 + thrower(deep - 1, x)
}

/** What is thrown: values of each shape, those of a word and those of the heap. */
const thrown = /** @type {const} */ ([
    1.5, null, undefined, 'abc', 'a string past a word', 7n, 1n << 100n, ['x', { y: ['z'] }],
])

/** A run of `f` by each command. @type {(f: () => unknown) => Effect<NodeOp, string, IoChannel>} */
const both = f => {
    const sandboxed = history(sandbox(f))
    const caught = historyStep(sandboxed, () => catch_(f))
    return mapStep(caught, ([c, { result, duration }]) =>
        `${text(result)} ${text(c)} ${duration >= 0 && duration < 60_000}`)
}

/** A line for `n`, whose text is made before the throw and written after it. @type {(n: number) => Effect<NodeOp, string, IoChannel>} */
const line = n => {
    const kept = /** @type {const} */ ([`kept ${n}`, { long: `a value of the heap, number ${n}` }])
    return mapStep(both(() => thrower(n, thrown[Number(n)])), said => `${said} ${text(kept)}`)
}

/** How a child ended, or why none started. @type {(command: string, args: readonly string[], cwd?: string) => Effect<NodeOp, string, never>} */
const child = (command, args, cwd) => {
    const started = history(spawn(command, args, { stdio: 'inherit', ...(cwd === undefined ? {} : { cwd }) }))
    const waited = historyStep(started, childWait)
    // a second wait answers what the first did
    const again = historyStep(waited, (_, c) => childWait(c))
    const said = mapStep(again, ([second, first]) => `${text(first)} ${text(second)}`)
    return resultStep(said, r => pureOk(r[0] === 'ok' ? r[1] : errorMessage(r[1])))
}

/** @type {NodeProgram} */
export const main = _options => {
    const lines = history(allOk(
        both(() => ['answered', { a: 1 }]),
        ...thrown.map((_, n) => line(n)),
    ))
    const counted = historyStep(lines, () => foldStep(
        pureOk(generate(5_000, i => i)),
        0,
        i => sum => mapStep(catch_(() => thrower(0, [i])), r => r[0] === 'error' ? sum + 1 : sum)))
    const said = historyStep(counted, (n, all) => log([...all, `${n} thrown`].join('\n')))
    const children = step(said, () => foldStep(
        pureOk([
            child('sh', ['-c', 'echo "$1"; exit 3', 'sh', 'a b']),
            child('sh', ['-c', 'pwd'], '/'),
            child('sh', ['-c', 'kill -9 $$']),
            child('no-such-program', []),
            child('sh', [], 'no-such-directory'),
        ]),
        undefined,
        e => () => step(e, log)))
    return exitStep(children)
}
