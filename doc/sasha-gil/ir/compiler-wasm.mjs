/** @module */
// Run from the repository root. See compiler-wasm.md for the protocol.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runNodeEffect } from '../../../fjs/effects/node/module.mjs'
import { resolve } from '../../../fjs/compiler/edag/module.f.js'
import { toFast } from '../../../fjs/edag/to_fast/module.f.js'
import { lower, lowerMade } from '../../../fjs/ir/from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../fjs/ir/from_fast/testlib.f.js'
import { errorTable } from '../../../fjs/ir/from_fast/link/module.f.js'
import { readL1 } from '../../../fjs/ir/from_fast/bundle/module.mjs'
import { cChecked, cRelease, readyOf, wasmChecked, wasmRelease } from '../../../fjs/ir/pipeline/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { emitUnits, header, isUnitName } from '../../../fjs/ir/c/module.f.js'
import { code, write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { contractFactory } from '../../../fjs/ir/host/js/module.mjs'
import { loadProgram } from '../../../fjs/ir/l0/host/load.mjs'

const start = performance.now()
let last = start
/** @param {string} stage @param {unknown} [detail] */
function mark(stage, detail) {
    const now = performance.now()
    console.log(JSON.stringify({ stage, ms: now - last, totalMs: now - start,
        peakKiB: process.resourceUsage().maxRSS, detail }))
    last = now
}
/** @template {readonly ["ok", unknown] | readonly ["error", unknown]} T @param {string} stage @param {T} result @returns {Extract<T, readonly ["ok", unknown]>[1]} */
function take(stage, result) {
    const [status, value] = result
    if (status === 'error') {
        mark(stage + ' refused', value)
        process.exit(1)
    }
    mark(stage)
    return /** @type {Extract<T, readonly ["ok", unknown]>[1]} */ (value)
}
/** @param {string} name */
const source = name => take(name, sourceOf(readFileSync(name, 'utf8')))
const errors = take('errors', errorTable(source('fjs/wasm/runtime/l1/error/module.f.js').fast))
const l1 = take('L1 source', readL1())
// The types that the lowering carries are taken as they are, as `fjs/ir/build` takes them: the
// `check` stage reads the whole module after.
const base = /** @type {const} */ ({ ...l1Runtime(errors), trusted: true })
// Inlining is bounded: a call of a helper of the module whose body inlined has more nodes
// than the function's limit is a call of the helper's own IR function. Each function starts
// at `startLimit`, or at `--inline-limit N` given anywhere among the arguments; a function
// whose emitted body passes `budget` is lowered again with half its limit, alone.
const startLimit = 5_000
const limitAt = process.argv.indexOf('--inline-limit')
const inlineLimit = limitAt < 0 ? startLimit : Number(process.argv[limitAt + 1])
if (!(inlineLimit >= 0)) { throw new Error('--inline-limit takes a number of nodes, 0 or more') }
const limited = limitAt < 0 ? process.argv : [...process.argv.slice(0, limitAt), ...process.argv.slice(limitAt + 2)]
// `--out FILE`, anywhere among the arguments, saves the binary that the rounds made, which
// compiler-wasm.run.mjs runs.
const outAt = limited.indexOf('--out')
const out = outAt < 0 ? undefined : limited[outAt + 1]
if (outAt >= 0 && (out === undefined || out.startsWith('--'))) { throw new Error('--out takes the path of the file to write') }
const saved = outAt < 0 ? limited : [...limited.slice(0, outAt), ...limited.slice(outAt + 2)]
// `--trap-reasons`, anywhere among the arguments, makes a debug build: each trap stores its
// site's code first, and a trap of `init` or of a call reads as `where: reason`
// (host-contract.md R8). It slows a run (a store before `unreachable` costs V8's cheap trap).
const reasons = saved.includes('--trap-reasons')
// `--checked`, anywhere among the arguments, keeps the tests that the runtime makes of its own data, whose
// traps are marked `assumed`: a block's length within its capacity, a count that is 0, a second free. A build
// without it is a release build, which the assume pass (fjs/ir/assume) takes them away from. A debug build is
// a checked build.
const trusting = !reasons && !saved.includes('--checked')
const rest = saved.filter(a => a !== '--trap-reasons' && a !== '--checked')
/** The value of the option `name`, anywhere among the arguments, and the arguments without it. @type {(name: string, args: readonly string[]) => readonly [string | undefined, readonly string[]]} */
const optionOf = (name, args) => {
    const k = args.indexOf(name)
    if (k < 0) { return [undefined, args] }
    if (args[k + 1] === undefined) { throw new Error(`${name} takes a value`) }
    return [args[k + 1], [...args.slice(0, k), ...args.slice(k + 2)]]
}
// `--target c` writes C in place of a binary, in the directory that `--out` names, for fjs/ir/c/host/build.mjs to
// build: `--units N` translation units of functions and the one that owns the state (c-backend.md, slice c6).
const [target = 'wasm', targeted] = optionOf('--target', rest)
if (target !== 'wasm' && target !== 'c') { throw new Error('--target takes wasm or c') }
const [unitsText = '64', united] = optionOf('--units', targeted)
const unitCount = Number(unitsText)
if (!(unitCount >= 1)) { throw new Error('--units takes a number, 1 or more') }
if (target === 'c' && out === undefined) { throw new Error('--target c takes --out, the directory to write') }
if (target === 'c' && reasons) { throw new Error('--trap-reasons is of --target wasm: C always says where it traps') }
// The chain of passes between the lowering and the emitter, by the target and whether the build is a release one.
const profile = target === 'c' ? (trusting ? cRelease : cChecked) : (trusting ? wasmRelease : wasmChecked)
// What a function may take, in bytes of its WASM body or characters of its C, before it is lowered again: V8 compiles
// no function body over 7,654,321 bytes (kV8MaxWasmFunctionSize); a C compiler has no limit, but its time grows faster
// than a function does, and none past 7,531,015 characters was measured (c-backend.md, "Status of c6").
const [budgetText = target === 'c' ? '10000000' : String(Math.floor(7_654_321 * 0.9)), argv] = optionOf('--budget', united)
const budget = Number(budgetText)
if (!(budget > 0)) { throw new Error('--budget takes a number, more than 0') }
const runtime = { ...base, l1: take('L1', lower(l1Whole, base)(l1.fast, l1.imports)) }
const file = argv[2] ?? 'fjs/stable.f.js'
// Keep both original exports live during normalization so dispatch is
// shared with the forwarding function and evaluated once at module scope.
/** @param {import('../../../fjs/edag/types.ts').Exp} root
 * @returns {import('../../../fjs/edag/types.ts').Exp} */
function withEntry(root) {
    if (root instanceof Array && root[0] === ',') {
        const parts = root[1]
        return [',', [...parts.slice(0, -1), withEntry(parts[parts.length - 1])]]
    }
    if (!(root instanceof Array) || root[0] !== '{}') throw Error('expected module exports')
    const [commands, main] = root[1]
    if (root[1].length !== 2 || commands[0] !== ':' || commands[1] !== 'commands'
        || main[0] !== ':' || main[1] !== 'main') throw Error('expected stable CLI exports')
    return ['{}', [commands, main, [':', 'entry', ['=>', 1, [main[2]], ['()', ['frame', 0], [['arg', 0]]]]]]]
}

/** @param {import('../../../fjs/js/ast/types.ts').Block} block
 * @returns {import('../../../fjs/js/ast/types.ts').Block} */
function entryOnly({ statements, exit }) {
    const value = exit[0] === 'yield' && exit[1][0]
    if (!(value instanceof Array) || value[0] !== 'object') throw Error('expected FAST exports')
    const [commands, main, entry] = value[1]
    if (commands[0] !== ':' || !(commands[2] instanceof Array) || commands[2][0] !== 'ref'
        || main[0] !== ':' || !(main[2] instanceof Array) || main[2][0] !== 'ref'
        || entry[0] !== ':' || entry[1] !== 'entry') {
        throw Error('expected shared commands and main')
    }
    return { statements, exit: ['yield', [['object', [[':', 'main', entry[2]]]]]] }
}

const adapt = file === '--cli'
const graph = take('resolve', await runNodeEffect(resolve(adapt ? argv[3] : file)))
const normalized = take('FAST', toFast(adapt ? withEntry(graph) : graph))
const fast = adapt ? entryOnly(normalized) : normalized
mark('module shape', [fast.statements.length, fast.exit[0]])
/**
 * The size in bytes of each function body of a WebAssembly module, as the
 * writer encodes it, by the name that its name section gives it.
 *
 * @param {import('../../../fjs/media/wasm/types.ts').Module} w
 * @returns {readonly (readonly [string, number])[]}
 */
const bodySizes = w => {
    const imported = w.imports.filter(i => i.desc[0] === 'func').length
    const names = new Map(w.customs.flatMap(c => c.content[0] === 'name' ? c.content[1].flatMap(sub => sub[0] === 'function' ? sub[1] : []) : []))
    return w.functions.map((f, k) => /** @type {const} */ ([names.get(k + imported) ?? `#${k + imported}`, code(f).length]))
}

/** @type {import('./compiler-wasm.types.ts').Emitted<Uint8Array<ArrayBuffer>>} */
const toWasm = ready => {
    const w = emit(ready, true, reasons)
    const bytes = Uint8Array.from(write(w))
    return [bytes, bytes.length, bodySizes(w)]
}

/** @type {import('./compiler-wasm.types.ts').Emitted<readonly (readonly [string, string])[]>} */
const toC = checked => {
    const { files, sizes } = take('C', emitUnits(checked, false, unitCount))
    const all = [...files, /** @type {const} */ (['program.h', take('program.h', header(checked))])]
    return [all, all.reduce((n, [, text]) => n + text.length, 0), sizes]
}

/** The start of the name of an export's body, which its bracket calls. */
const bracketed = 'bracket.body.'

/**
 * The output of a round, each limit in `limits` by name, else `inlineLimit`:
 * it lowers again only the functions in `halved`, whose limit the last round
 * halved, and keeps the others as `made`, what the rounds before made them.
 * Where a body passes the budget, the next round halves its limit.
 *
 * @type {<T>(emitted: import('./compiler-wasm.types.ts').Emitted<T>, round: number, limits: ReadonlyMap<string, number>, made: ReadonlyMap<string, import('../../../fjs/ir/types.ts').Fn>, halved: ReadonlySet<string>) => T}
 */
const compileRound = (emitted, round, limits, made, halved) => {
    const lowered = take('lower', lowerMade({}, { ...runtime, inlineLimit: name => limits.get(name) ?? inlineLimit, reuse: name => halved.has(name) ? undefined : made.get(name) })(fast))
    // The program lowers with D1, the lowering's default; what D1 decided for its object literals:
    // sites, literals, objects, products, truncations, budget, steps.
    mark('D1', lowered.d1)
    const all = new Map([...made, ...lowered.made])
    const [output, size, sizes] = emitted(take('pipeline', readyOf(profile)(lowered.module)))
    mark('emit', [round, size])
    // An export's body is in its bracket, which the Heap's enter and leave wrap.
    const over = sizes.filter(([, n]) => n > budget).map(([name, n]) => /** @type {const} */ ([name.startsWith(bracketed) ? name.slice(bracketed.length) : name, n]))
    if (over.length === 0) { return output }
    mark('over budget', over)
    for (const [name] of over) {
        if (!all.has(name) || (limits.get(name) ?? inlineLimit) === 0) { throw new Error(`${name}: its body passes ${budget} bytes with nothing more to outline`) }
    }
    const next = new Map([...limits, ...over.map(([name]) => /** @type {const} */ ([name, Math.floor((limits.get(name) ?? inlineLimit) / 2)]))])
    return compileRound(emitted, round + 1, next, all, new Set(over.map(([name]) => name)))
}
if (target === 'c') {
    const dir = /** @type {string} */ (out)
    const files = compileRound(toC, 1, new Map(), new Map(), new Set())
    mkdirSync(dir, { recursive: true })
    // The build takes every unit in the directory: one of an earlier run with more units would define functions twice.
    for (const name of readdirSync(dir)) { if (isUnitName(name)) { rmSync(join(dir, name)) } }
    for (const [name, text] of files) { writeFileSync(join(dir, name), text) }
    mark('out', [dir, files.length])
    process.exit(0)
}
const bytes = compileRound(toWasm, 1, new Map(), new Map(), new Set())
if (out !== undefined) {
    writeFileSync(out, bytes)
    mark('out', [out, bytes.length])
}
const compiled = new WebAssembly.Module(bytes)
mark('WebAssembly.Module', WebAssembly.Module.imports(compiled))
const { exports: api, host, trapped } = loadProgram(contractFactory())(compiled)
mark('instantiate and init', [Object.keys(api), host.imports.memory.buffer.byteLength])
for (const pair of argv.slice(adapt ? 4 : 3)) {
    const [argument, expected] = JSON.parse(pair)
    const input = host.own(argument)
    const main = /** @type {(x: bigint) => bigint} */ (api.main)
    const answer = (() => {
        try { return main(input) } catch (e) { throw trapped(e) }
    })()
    const value = host.take(answer)
    host.drop(answer)
    host.drop(input)
    mark('call', [argument, value, host.imports.memory.buffer.byteLength])
    if (value !== expected) throw Error('unexpected result')
}
