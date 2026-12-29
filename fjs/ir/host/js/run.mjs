/**
 * Runs a program of effects that was built into WebAssembly as a command: from the repository root,
 * `node fjs/ir/host/js/run.mjs FILE ARGS...` instantiates the binary, runs its `init`, calls `main` with the
 * CLI's options and runs the effect that it answers, as `fjs/effects/node/module.mjs` runs a program of
 * JavaScript. The binary is what `fjs/ir/build --target wasm` writes, or the stable CLI that
 * [compiler-wasm.mjs](../../../../doc/sasha-gil/ir/compiler-wasm.mjs) saves with `--out FILE`
 * ([compiler-wasm.md](../../../../doc/sasha-gil/ir/compiler-wasm.md), "Self-compile"). A trap of a debug build, in
 * `init`, `main` or an effect's continuation, reads as its site, `where: reason`
 * ([host-contract.md](../../../../doc/sasha-gil/ir/host-contract.md) R8); a trap of a release build reads as the
 * engine's.
 *
 * @module
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setFlagsFromString } from 'node:v8'
import { exitCode } from '../../../effects/node/module.f.js'
import { runNodeEffect } from '../../../effects/node/module.mjs'
import { contractFactory, keepFunction } from './module.mjs'
import { loadProgram } from '../../l0/host/load.mjs'
import { toPosix } from '../../../path/module.f.js'

/**
 * The effect `e` of the binary, where each step gives back the step before it: a continuation is kept, so its
 * results get a scope of their own, and then `release` gives back the step that answered `e`, with what that step
 * held. The host holds an answer that holds IR functions as long as the scope it was borrowed in, so without this
 * every effect of the run stays held, one Heap root entry each, until the program ends (stage 3 ran out of the
 * Heap's 4,029 root entries this way).
 *
 * @type {(e: any, release: () => void) => any}
 */
const stepped = (e, release) => {
    if (typeof e === 'function') {
        return () => {
            const r = e()
            release()
            return r
        }
    }
    const { command, payload, continuation } = e
    return {
        command,
        payload: command === 'all' ? payload.map((/** @type {any} */ x) => stepped(x, () => {})) : payload,
        continuation: (/** @type {unknown} */ x) => {
            const kept = keepFunction(continuation)
            release()
            return stepped(kept(x), kept.release)
        },
    }
}

const file = process.argv[2]
if (file === undefined) { throw new Error('usage: node fjs/ir/host/js/run.mjs FILE ARGS...') }
const engine = 'Bun' in globalThis ? 'bun' : 'Deno' in globalThis ? 'deno' : 'node'
// V8 inlines few of a large binary's many small functions by default. With more of them inlined, the compiler builds
// itself about a tenth faster (compiler-wasm.md, "Self-compile"). V8 reads the flags when it compiles a function, so
// they are set before the binary is.
if (engine === 'node') { ['--wasm-inlining-budget=60000', '--wasm-inlining-factor=12'].forEach(flag => setFlagsFromString(flag)) }
const start = performance.now()
const compiled = new WebAssembly.Module(readFileSync(file))
const compiledAt = performance.now()
const { exports: api, host, trapped } = loadProgram(contractFactory())(compiled)
const loadedAt = performance.now()
console.error(JSON.stringify({ stage: 'load', compileMs: compiledAt - start, initMs: loadedAt - compiledAt }))
// The stable CLI's options (fjs/effects/node/module.mjs), as plain data the binary takes a copy of: its arguments, the
// environment (`INIT_CWD` picks what `compile` checks), the repository root. Its streams and test context are host
// objects, which no program owns.
const options = {
    args: process.argv.slice(3),
    env: { ...process.env },
    std: {},
    packageRoot: toPosix(fileURLToPath(new URL('../../../..', import.meta.url))),
    engine,
}
const input = host.own(options)
const main = /** @type {(x: bigint) => bigint} */ (api.main)
const answer = (() => {
    try { return main(input) } catch (e) { throw trapped(e) }
})()
host.drop(input)
// The answer stays owned: the effect's continuations are borrowed from it.
const effect = /** @type {ReturnType<import('../../../effects/node/types.ts').NodeProgram>} */ (host.take(answer))
const code = await (async () => {
    try { return await runNodeEffect(stepped(effect, () => {})) } catch (e) { throw trapped(e) }
})()
console.error(JSON.stringify({ stage: 'run', ms: performance.now() - loadedAt, code, maxRssKiB: process.resourceUsage().maxRSS }))
process.exitCode = exitCode(code)
