// @ts-check
/**
 * Re-runs the inventory of [refusals.md](./refusals.md). From the repository root,
 * `node doc/sasha-gil/ir/refusals.run.mjs DIR [ID...]` writes each program into a directory of its own
 * under `DIR`, compiles it as [compiler-wasm.mjs](./compiler-wasm.mjs) compiles the compiler (L1 linked,
 * D1 on, inline limit 5000, then `lifetime`, `check` and `emit`), runs what compiled on the JS host and on
 * Node with the same arguments, and prints one JSON line per program: `ok` with the size of the module and
 * the calls whose answers differ, or the stage that refused and its message. Given ids, it runs only those.
 *
 * The programs are the compiler demo's examples (`fjs/compiler/examples`), the witnesses and the arity
 * witnesses of [refusals.witnesses.mjs](./refusals.witnesses.mjs). A witness's default export is called
 * through `main = (a, b) => f(a, b)`. An example is compiled as written first; where its `main` has a
 * rest parameter (E2), it is compiled again as `(a, b) => f(a, b)`; it is called once, with no
 * arguments. A `main` that is a value (E1) is read, as `value.main`.
 * A prototype, not part of the build.
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runNodeEffect } from '../../../fjs/effects/node/module.mjs'
import { resolve } from '../../../fjs/compiler/edag/module.f.js'
import { examples, dependenciesOf } from '../../../fjs/compiler/examples/module.f.js'
import { toFast } from '../../../fjs/edag/to_fast/module.f.js'
import { lower, lowerMade } from '../../../fjs/ir/from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../fjs/ir/from_fast/testlib.f.js'
import { errorTable } from '../../../fjs/ir/from_fast/link/module.f.js'
import { readL1 } from '../../../fjs/ir/from_fast/bundle/module.mjs'
import { lifetime } from '../../../fjs/ir/lifetime/module.f.js'
import { check } from '../../../fjs/ir/check/module.f.js'
import { valueExport } from '../../../fjs/ir/from_fast/values/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { contractFactory } from '../../../fjs/ir/host/js/module.mjs'
import { loadProgram } from '../../../fjs/ir/l0/host/load.mjs'
import { arityWitnesses, witnesses } from './refusals.witnesses.mjs'

/** A stage's refusal, which ends the program's run. */
class Refused extends Error {
    /** @param {string} stage @param {unknown} why */
    constructor(stage, why) {
        super(stage)
        this.stage = stage
        this.why = why
    }
}

/**
 * The value of an `ok` result; an `error` throws as the stage's refusal.
 *
 * @template {readonly ['ok', unknown] | readonly ['error', unknown]} T
 * @param {string} stage
 * @param {T} result
 * @returns {Extract<T, readonly ['ok', unknown]>[1]}
 */
const take = (stage, result) => {
    if (result[0] === 'error') { throw new Refused(stage, result[1]) }
    return /** @type {Extract<T, readonly ['ok', unknown]>[1]} */ (result[1])
}

const [dir, ...only] = process.argv.slice(2)
if (dir === undefined) { throw new Error('usage: node doc/sasha-gil/ir/refusals.run.mjs DIR [ID...]') }

/** @param {string} name */
const source = name => take(name, sourceOf(readFileSync(name, 'utf8')))
const errors = take('errors', errorTable(source('fjs/wasm/runtime/l1/error/module.f.js').fast))
const l1 = take('L1 source', readL1())
const base = l1Runtime(errors)
const runtime = { ...base, l1: take('L1', lower(l1Whole, base)(l1.fast, l1.imports)), d1: {}, inlineLimit: 5000 }

/**
 * A value as one line of text that tells apart what `===` and a JSON round trip do not: `-0`, `NaN`,
 * a bigint, `undefined`, a function.
 *
 * @type {(v: unknown) => string}
 */
const show = v => v === undefined ? 'undefined'
    : v === null ? 'null'
    : typeof v === 'bigint' ? `${v}n`
    : typeof v === 'number' ? (Object.is(v, -0) ? '-0' : String(v))
    : typeof v === 'string' ? JSON.stringify(v)
    : typeof v === 'boolean' ? String(v)
    : typeof v === 'function' ? 'function'
    : v instanceof Array ? `[${v.map(show).join(',')}]`
    : typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${show(x)}`).join(',')}}`
    : String(v)

/**
 * What a thrown value reads as: an error by its name only, since L1's messages copy NaNVM's
 * (`'TypeError: …'`), not the engine's.
 *
 * @type {(e: unknown) => string}
 */
const thrownAs = e => e instanceof Error ? `throw ${e.name}`
    : typeof e === 'string' && /^[A-Z][A-Za-z]*Error: /.test(e) ? `throw ${e.slice(0, e.indexOf(':'))}`
    : `throw ${show(e)}`

/** What `main` answers `args`: its call's answer, or itself where it is no function. @type {(main: unknown, args: readonly unknown[]) => unknown} */
const answerOf = (main, args) => typeof main === 'function' ? main(...args) : main

/** Node's answer of `main` for `args`. @type {(main: () => unknown, args: readonly unknown[]) => string} */
const onNode = (main, args) => {
    try {
        return show(answerOf(main(), args))
    } catch (e) {
        return thrownAs(e)
    }
}

/**
 * The JS host's answer of the module's `main` of two arguments, a missing one `undefined`: a throw of
 * the program is read from its Heap, and any other trap as the loader reads it. A `main` that the
 * program exports as a value, `value.main`, is read, and called with `args` where it is a function.
 *
 * @type {(bytes: Uint8Array<ArrayBuffer>, args: readonly unknown[]) => string}
 */
const onWasm = (bytes, args) => {
    /** @type {ReturnType<ReturnType<typeof loadProgram>>} */
    let loaded
    try {
        loaded = loadProgram(contractFactory())(new WebAssembly.Module(bytes))
    } catch (e) {
        // A throw of `init`, a module constant's, reads as the loader gives it: its text, `'TypeError: …'`.
        return thrownAs(e instanceof Error ? e.message : e)
    }
    const { exports: api, host, trapped } = loaded
    const owned = [args[0], args[1]].map(x => host.own(x))
    const main = /** @type {((...a: bigint[]) => bigint) | undefined} */ (api['main'])
    try {
        if (main === undefined) {
            const held = /** @type {() => bigint} */ (api[valueExport('main')])()
            const read = show(answerOf(host.take(held), args))
            host.drop(held)
            return read
        }
        const answer = main(...owned)
        const v = host.take(answer)
        host.drop(answer)
        return show(v)
    } catch (e) {
        const has = /** @type {(() => number) | undefined} */ (api['heap.has_thrown'])
        if (has !== undefined && has() !== 0) {
            const t = /** @type {() => bigint} */ (api['heap.take_thrown'])()
            return thrownAs(host.take(t))
        }
        // A function of the program that the host called throws the value itself.
        return main === undefined && !(e instanceof WebAssembly.RuntimeError) ? thrownAs(e) : `trap ${String(trapped(e))}`
    }
}

/** How many wrappers have been written, so that each import of one is a module of its own for Node. */
let wrappers = 0

/**
 * Compiles the program whose main module is `main` in `at`, with `main` exported as `wrap` of its
 * default export `f`, and makes each call of `inputs` on the JS host and on Node, which imports the same
 * wrapper: a module that throws as it loads (`export default [1, 2][5].x`) throws on each call.
 *
 * @type {(at: string, main: string, wrap: string, inputs: readonly (readonly unknown[])[]) => Promise<Record<string, unknown>>}
 */
const run = async (at, main, wrap, inputs) => {
    const wrapper = join(at, 'zz_main.f.js')
    writeFileSync(wrapper, `import f from './${main}'\nexport const main = ${wrap}\n`)
    try {
        const graph = take('resolve', await runNodeEffect(resolve(wrapper)))
        const lowered = take('lower', lowerMade({}, runtime)(take('FAST', toFast(graph))))
        const bytes = Uint8Array.from(write(emit(take('check', check(take('lifetime', lifetime(lowered.module)))), true, false)))
        wrappers = wrappers + 1
        /** @type {() => unknown} */
        const f = await import(`${pathToFileURL(wrapper).href}?${wrappers}`).then(m => () => m.main, e => () => { throw e })
        const diffs = inputs.flatMap(args => {
            const node = onNode(f, args)
            const wasm = onWasm(bytes, args)
            return node === wasm ? [] : [{ args: args.map(show), node, wasm }]
        })
        return { ok: bytes.length, calls: inputs.length, ...(diffs.length > 0 ? { diffs } : {}) }
    } catch (e) {
        if (!(e instanceof Refused)) { throw e }
        return { stage: e.stage, why: typeof e.why === 'string' ? e.why : JSON.stringify(e.why) }
    }
}

/** @type {(id: string, files: Readonly<Record<string, string>>) => string} */
const place = (id, files) => {
    const at = join(dir, id)
    mkdirSync(at, { recursive: true })
    for (const [name, text] of Object.entries(files)) { writeFileSync(join(at, name === 'main' ? `${id}.f.js` : name), `${text}\n`) }
    return at
}

/** @type {(id: string) => boolean} */
const wanted = id => only.length === 0 || only.includes(id)

for (const [, text, id] of examples) {
    if (!wanted(id)) { continue }
    const at = place(id, { main: text, ...Object.fromEntries(dependenciesOf(id)) })
    const first = await run(at, `${id}.f.js`, 'f', [[]])
    const why = typeof first['why'] === 'string' ? first['why'] : ''
    const wrap = why.endsWith('a rest parameter is not in this slice') ? '(a, b) => f(a, b)' : null
    console.log(JSON.stringify({ id, area: 'example', ...first, ...(wrap === null ? {} : { wrapped: { wrap, ...await run(at, `${id}.f.js`, wrap, [[]]) } }) }))
}
for (const [id, area, files, inputs] of [...witnesses, ...arityWitnesses]) {
    if (!wanted(id)) { continue }
    // A witness that is only compiled proves nothing about its answers.
    if (inputs.length === 0) { throw new Error(`${id}: a witness has no inputs`) }
    console.log(JSON.stringify({ id, area, ...await run(place(id, files), `${id}.f.js`, '(a, b) => f(a, b)', inputs) }))
}
