/** @module */
// Run from the repository root. See compiler-wasm.md for the protocol.
import { readFileSync } from 'node:fs'
import { runNodeEffect } from '../../../fjs/effects/node/module.mjs'
import { resolve } from '../../../fjs/compiler/edag/module.f.js'
import { toFast } from '../../../fjs/edag/to_fast/module.f.js'
import { lower } from '../../../fjs/ir/from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../fjs/ir/from_fast/testlib.f.js'
import { errorTable } from '../../../fjs/ir/from_fast/link/module.f.js'
import { lifetime } from '../../../fjs/ir/lifetime/module.f.js'
import { check } from '../../../fjs/ir/check/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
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
const l1 = source('fjs/wasm/runtime/l1/module.f.js')
const base = l1Runtime(errors)
// Inlining is bounded: a call of a helper of the module whose body inlined has more nodes
// than the function's limit is a call of the helper's own IR function. Each function starts
// at `startLimit`, or at `--inline-limit N` given anywhere among the arguments; a function
// whose emitted body passes `budget` is lowered again with half its limit, alone.
const startLimit = 5000
// V8 compiles no function body over 7,654,321 bytes (kV8MaxWasmFunctionSize).
const budget = Math.floor(7654321 * 0.9)
const limitAt = process.argv.indexOf('--inline-limit')
const inlineLimit = limitAt < 0 ? startLimit : Number(process.argv[limitAt + 1])
if (!(inlineLimit >= 0)) { throw new Error('--inline-limit takes a number of nodes, 0 or more') }
const argv = limitAt < 0 ? process.argv : [...process.argv.slice(0, limitAt), ...process.argv.slice(limitAt + 2)]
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
 * The size in bytes of each function body of a WebAssembly binary, by the
 * name that its name section gives it.
 *
 * @param {Uint8Array} bytes
 * @returns {Map<string, number>}
 */
const bodySizes = bytes => {
    let p = 8
    const u = () => { let r = 0, s = 0, b; do { b = bytes[p++]; r += (b & 0x7f) * 2 ** s; s += 7 } while (b & 0x80); return r }
    const text = (/** @type {number} */ n) => { const t = new TextDecoder().decode(bytes.subarray(p, p + n)); p += n; return t }
    let imported = 0
    /** @type {number[]} */
    const sizes = []
    const names = new Map()
    while (p < bytes.length) {
        const id = bytes[p++]
        const end = u() + p
        if (id === 2) {
            for (let i = u(); i > 0; i--) {
                text(u()); text(u())
                const kind = bytes[p++]
                if (kind === 0) { u(); imported++ }
                else if (kind === 1) { p++; if (bytes[p++] & 1) { u() } u() }
                else if (kind === 2) { if (bytes[p++] & 1) { u() } u() }
                else { p += 2 }
            }
        }
        if (id === 10) { for (let i = u(); i > 0; i--) { const n = u(); sizes.push(n); p += n } }
        if (id === 0 && text(u()) === 'name') {
            while (p < end) {
                const sub = bytes[p++]
                const subEnd = u() + p
                if (sub === 1) { for (let i = u(); i > 0; i--) { const k = u(); names.set(k, text(u())) } }
                p = subEnd
            }
        }
        p = end
    }
    return new Map(sizes.map((n, k) => [names.get(k + imported) ?? `#${k + imported}`, n]))
}

// Each round lowers again only the functions whose limit it halved; the others are as the last round made them.
/** @type {Map<string, number>} */
const limits = new Map()
/** @type {Map<string, import('../../../fjs/ir/types.ts').Fn>} */
const made = new Map()
/** @type {Set<string>} */
let halved = new Set()
/** @type {Uint8Array<ArrayBuffer>} */
let bytes = new Uint8Array()
for (let round = 1; ; round++) {
    /** @type {import('../../../fjs/ir/from_fast/types.ts')._Reuse} */
    const reuse = { prior: name => halved.has(name) ? undefined : made.get(name), seen: (name, f) => { made.set(name, f) } }
    const ir = take('lower', lower({}, { ...runtime, inlineLimit: name => limits.get(name) ?? inlineLimit, reuse })(fast))
    const owned = take('lifetime', lifetime(ir))
    const checked = take('check', check(owned))
    bytes = Uint8Array.from(write(emit(checked)))
    mark('emit', [round, bytes.length])
    // An export's body is in its bracket, which the Heap's enter and leave wrap.
    const over = [...bodySizes(bytes)].filter(([, n]) => n > budget).map(([name, n]) => /** @type {const} */ ([name.replace(/^bracket\.body\./, ''), n]))
    if (over.length === 0) { break }
    mark('over budget', over)
    for (const [name] of over) {
        const limit = limits.get(name) ?? inlineLimit
        if (!made.has(name) || limit === 0) { throw new Error(`${name}: its body passes ${budget} bytes with nothing more to outline`) }
        limits.set(name, Math.floor(limit / 2))
    }
    halved = new Set(over.map(([name]) => name))
}
const compiled = new WebAssembly.Module(bytes)
mark('WebAssembly.Module', WebAssembly.Module.imports(compiled))
const { exports: api, host } = loadProgram(contractFactory())(compiled)
mark('instantiate and init', [Object.keys(api), host.imports.memory.buffer.byteLength])
for (const pair of argv.slice(adapt ? 4 : 3)) {
    const [argument, expected] = JSON.parse(pair)
    const input = host.own(argument)
    const main = /** @type {(x: bigint) => bigint} */ (api.main)
    const answer = main(input)
    const value = host.take(answer)
    host.drop(answer)
    host.drop(input)
    mark('call', [argument, value, host.imports.memory.buffer.byteLength])
    if (value !== expected) throw Error('unexpected result')
}
