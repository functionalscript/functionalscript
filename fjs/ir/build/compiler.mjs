#!/usr/bin/env node

/**
 * Builds the `build` command itself as a native program, `OUT/program`:
 * Node writes the C of [`main.f.js`](./main.f.js) to the directory `OUT`, and
 * [`build.mjs`](../c/host/build.mjs) compiles it. From a shell:
 *
 * ```sh
 * node fjs/ir/build/compiler.mjs OUT [--cc clang] [--jobs N] [--no-pgo]
 * ```
 *
 * The C compiler optimizes it for what it runs (PGO): the program is built
 * twice, and between the two it counts what it does as it builds the C
 * host's [CLI program](../c/host/cli.f.js), which goes through every stage.
 * With clang that takes `llvm-profdata`, `lld` and clang's profile runtime,
 * `libclang-rt-18-dev` on Ubuntu; `--no-pgo` builds once, and counts nothing.
 *
 * @module
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { build } from '../c/host/build.mjs'

const { values: { cc, jobs, 'no-pgo': noPgo }, positionals: [dir, ...rest] } = parseArgs({
    allowPositionals: true,
    options: { cc: { type: 'string' }, jobs: { type: 'string' }, 'no-pgo': { type: 'boolean' } },
})
if (dir === undefined || rest.length > 0) { throw new Error('usage: node fjs/ir/build/compiler.mjs OUT [--cc CC] [--jobs N] [--no-pgo]') }
if (jobs !== undefined && !(Number(jobs) >= 1)) { throw new Error('--jobs takes a number, 1 or more') }
const out = resolve(dir)

// The command reads a program and its imports by their paths from the root of the repository.
process.chdir(fileURLToPath(new URL('../../..', import.meta.url)))
const written = spawnSync(process.execPath, [...process.execArgv, 'fjs/ir/build/main.mjs', 'build', 'fjs/ir/build/main.f.js', out], { stdio: 'inherit' })
if (written.status !== 0) { throw new Error(`the build of the C failed: ${written.signal ?? written.status}`) }

const trained = mkdtempSync(join(tmpdir(), 'compiler-pgo-'))
try {
    await build(out, {
        cc,
        jobs: jobs === undefined ? undefined : Number(jobs),
        pgo: noPgo === true ? undefined : ['build', 'fjs/ir/c/host/cli.f.js', trained],
    })
} finally {
    rmSync(trained, { recursive: true, force: true })
}
console.log(join(out, 'program'))
