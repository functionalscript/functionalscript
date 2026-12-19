/** @module */
// Runs a compiler that compiler-wasm.mjs built and saved with `--out FILE`, as the stable CLI: from the
// repository root, `node doc/sasha-gil/ir/compiler-wasm.run.mjs FILE ARGS...` instantiates the binary, runs its
// `init`, calls `main` with the CLI's options and runs the effect that it answers, as `fjs/fjs.mjs ARGS...`
// would. See compiler-wasm.md, "Self-compile".
import { readFileSync } from 'node:fs'
import { runNodeEffect } from '../../../fjs/effects/node/module.mjs'
import { contractFactory } from '../../../fjs/ir/host/js/module.mjs'
import { loadProgram } from '../../../fjs/ir/l0/host/load.mjs'

const file = process.argv[2]
if (file === undefined) { throw new Error('usage: node doc/sasha-gil/ir/compiler-wasm.run.mjs FILE ARGS...') }
const start = performance.now()
const compiled = new WebAssembly.Module(readFileSync(file))
const compiledAt = performance.now()
const { exports: api, host } = loadProgram(contractFactory())(compiled)
const loadedAt = performance.now()
console.error(JSON.stringify({ stage: 'load', compileMs: compiledAt - start, initMs: loadedAt - compiledAt }))
const options = { args: process.argv.slice(3), env: {}, std: {}, packageRoot: process.cwd(), engine: 'node' }
const input = host.own(options)
const main = /** @type {(x: bigint) => bigint} */ (api.main)
const answer = main(input)
host.drop(input)
// The answer stays owned: the effect's continuations are borrowed from it.
const effect = /** @type {Parameters<typeof runNodeEffect>[0]} */ (host.take(answer))
const code = await runNodeEffect(effect)
console.error(JSON.stringify({ stage: 'run', ms: performance.now() - loadedAt, code, maxRssKiB: process.resourceUsage().maxRSS }))
process.exitCode = code instanceof Array && code[0] === 'ok' && typeof code[1] === 'number' ? code[1] : 1
