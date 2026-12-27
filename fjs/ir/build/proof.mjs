/**
 * The host proof of the `build` command: the directory that it writes for
 * the C host's [CLI program](../c/host/cli.f.js), taken away from the
 * repository, builds with `make` and each C compiler that is there, and the
 * program writes what the original writes on Node. It is skipped where there
 * is no `make`, no C compiler, or on Windows. A WebAssembly module that it
 * writes runs in the JavaScript host.
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contractFactory } from '../host/js/module.mjs'
import { loadProgram } from '../l0/host/load.mjs'

/** Whether a program is there. @type {(name: string) => boolean} */
const has = name => spawnSync(name, ['--version']).status === 0

const compilers = process.platform === 'win32' || !has('make') ? [] : ['gcc', 'clang'].filter(has)

const at = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url))

/** Runs a program to its end, which must be a success. @type {(command: string, args: readonly string[], cwd?: string) => void} */
const succeeds = (command, args, cwd) => {
    const ran = spawnSync(command, args, { encoding: 'utf8', cwd })
    assert.equal(ran.status, 0, `${command} ${args.join(' ')}\n${ran.stderr}`)
}

const node = `
const { run } = await import(${JSON.stringify(new URL('../../effects/node/module.mjs', import.meta.url).href)})
const { main } = await import(${JSON.stringify(new URL('../c/host/cli.f.js', import.meta.url).href)})
await run(options => main({ ...options, args: ['in.txt', 'd', './d/a.txt'] }))
`

export const proof = {
    // The module of a program answers in the JavaScript host.
    wasm: () => {
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const input = join(root, 'add.f.js')
            const output = join(root, 'out', 'add.wasm')
            writeFileSync(input, 'export const main = x => x + 1\n')
            succeeds(process.execPath, [at('./main.mjs'), 'build', input, output, '--target', 'wasm'])
            const { exports: api, host } = loadProgram(contractFactory())(new WebAssembly.Module(readFileSync(output)))
            const main = /** @type {(x: bigint) => bigint} */ (api.main)
            assert.equal(host.take(main(host.own(41))), 42)
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    make: () => {
        if (compilers.length === 0) { return }
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const dir = join(root, 'c')
            succeeds(process.execPath, [at('./main.mjs'), 'build', at('../c/host/cli.f.js'), dir, '--units', '4'])
            const work = join(root, 'work')
            /** What a run in a fresh directory writes, and its exit code. @type {(command: string, args: readonly string[]) => readonly unknown[]} */
            const ran = (command, args) => {
                rmSync(work, { recursive: true, force: true })
                mkdirSync(join(work, 'd'), { recursive: true })
                writeFileSync(join(work, 'in.txt'), 'first line\nsecond\n')
                writeFileSync(join(work, 'd', 'a.txt'), '')
                const { status, stdout, stderr } = spawnSync(command, args, { encoding: 'utf8', cwd: work })
                return [status, stdout, stderr]
            }
            const expected = ran(process.execPath, ['--input-type=module', '-e', node])
            assert.equal(expected[0], 3)
            for (const cc of compilers) {
                // LTO of clang takes lld, which a machine may not have.
                succeeds('make', ['-s', '-j4', `CC=${cc}`, ...(cc === 'clang' ? ['LTO='] : [])], dir)
                assert.deepEqual(ran(join(dir, 'program'), ['in.txt', 'd', './d/a.txt']), expected, cc)
                succeeds('make', ['-s', 'clean'], dir)
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
}
