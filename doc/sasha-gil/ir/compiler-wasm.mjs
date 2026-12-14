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
import { counting } from '../../../fjs/ir/l0/host/count/module.mjs'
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
const runtime = { ...base, l1: take('L1', lower(l1Whole, base)(l1.fast, l1.imports)) }
const file = process.argv[2] ?? 'fjs/stable.f.js'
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
const graph = take('resolve', await runNodeEffect(resolve(adapt ? process.argv[3] : file)))
const normalized = take('FAST', toFast(adapt ? withEntry(graph) : graph))
const fast = adapt ? entryOnly(normalized) : normalized
mark('module shape', [fast.statements.length, fast.exit[0]])
const ir = take('lower', lower({}, runtime)(fast))
const owned = take('lifetime', lifetime(ir))
const checked = take('check', check(owned))
const bytes = Uint8Array.from(write(emit(checked)))
mark('emit', bytes.length)
const compiled = new WebAssembly.Module(bytes)
mark('WebAssembly.Module', WebAssembly.Module.imports(compiled))
const { exports: api, host } = loadProgram((values, { data, entries, scratch }) =>
    counting(values, data, entries, undefined, scratch))(compiled)
mark('instantiate and init', [Object.keys(api), host.imports.memory.buffer.byteLength])
for (const pair of process.argv.slice(adapt ? 4 : 3)) {
    const [argument, expected] = JSON.parse(pair)
    const input = host.own(argument)
    const main = /** @type {(x: bigint) => bigint} */ (api.main)
    const answer = main(input)
    const value = host.read(answer)
    host.imports.drop(answer)
    host.imports.drop(input)
    mark('call', [argument, value, host.imports.memory.buffer.byteLength])
    if (value !== expected) throw Error('unexpected result')
}
