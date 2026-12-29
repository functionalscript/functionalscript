/**
 * Builds a program that `emitUnits` of [`fjs/ir/c`](../module.f.js) wrote in
 * a directory, with the C host beside this file: each translation unit by a
 * C compiler of its own, as many at once as the machine runs, then the link
 * (c-backend.md, slice c6). From a shell:
 *
 * ```sh
 * node fjs/ir/c/host/build.mjs DIR [--cc clang] [--out DIR/program] [--jobs N] [--no-lto] [--pgo ARGS] [-O2 ...]
 * ```
 *
 * The link optimizes the units together (LTO), so that the runtime's small
 * functions, all in one unit, are inlined in the others; with clang that
 * takes `lld`, but on macOS. `--no-lto` leaves it out. `--pgo ARGS` builds
 * twice: the program first counts what it runs, given `ARGS`, a JSON array
 * of its arguments, in the working directory, and the second build is
 * optimized for that. With clang it takes `llvm-profdata`. Any other
 * argument goes to the compiler, after the ones that every build needs, in
 * place of `-O2`. The program is a CLI program: its `main` is the host's.
 *
 * [`makefile`](./makefile/module.f.js) writes the same build for `make`.
 *
 * @module
 *
 * @import { BuildOptions } from './types.ts'
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isUnitName } from '../module.f.js'

const host = fileURLToPath(new URL('.', import.meta.url))

/** The files of the host of a CLI program. */
const parts = ['host.c', 'effects.c', 'copies.c', 'image.c', 'main.c'].map(x => join(host, x))

/**
 * Where the program's memory begins, as [`makefile`](./makefile/module.f.js)
 * says it: a constant on Linux on x86-64, and elsewhere what the system picks.
 *
 * @type {readonly string[]}
 */
const base = process.platform === 'linux' && process.arch === 'x64' ? ['-DFJSM_BASE=0x40000000'] : []

/** Runs the compiler, to what it writes on `stderr`, or throws that where it fails. @type {(cc: string, args: readonly string[]) => Promise<string>} */
const run = (cc, args) => new Promise((done, fail) => {
    const child = spawn(cc, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    /** @type {string[]} */
    const text = []
    child.stderr.setEncoding('utf8').on('data', x => { text.push(x) })
    child.on('error', fail)
    child.on('close', (code, signal) => {
        if (code === 0) { done(text.join('')) } else { fail(new Error(`${cc} ${args.join(' ')}: ${signal ?? code}\n${text.join('')}`)) }
    })
})

/** Whether the compiler is clang: its version says so. @type {(cc: string) => boolean} */
const isClang = cc => spawnSync(cc, ['--version'], { encoding: 'utf8' }).stdout.includes('clang')

/** The path of a program of the compiler's toolchain, or `null` where it finds none. @type {(cc: string, name: string) => string | null} */
const toolOf = (cc, name) => {
    const path = spawnSync(cc, [`-print-prog-name=${name}`], { encoding: 'utf8' }).stdout.trim()
    // The compiler answers the bare name where it finds no such program.
    return isAbsolute(path) ? path : null
}

/** Whether the compiler can link with LTO: gcc can, and clang where it finds `lld`, or on macOS, whose linker can. @type {(cc: string) => boolean} */
export const hasLto = cc => !isClang(cc) || process.platform === 'darwin' || toolOf(cc, 'ld.lld') !== null

/** The flags of LTO, for the compiler and the link. @type {(cc: string, jobs: number) => readonly string[]} */
const ltoFlags = (cc, jobs) => {
    if (!hasLto(cc)) { throw new Error(`${cc} finds no ld.lld to link with LTO: install lld, or build with --no-lto`) }
    return isClang(cc) ? ['-flto=thin', ...(process.platform === 'darwin' ? [] : ['-fuse-ld=lld'])] : [`-flto=${jobs}`]
}

/**
 * What the link with a profile takes: with one, clang by default takes ten
 * times larger functions into each unit where a call is hot. Three times is
 * as fast a program, and a third less time to link. Only `lld` is told.
 *
 * @type {readonly string[]}
 */
const profileLink = process.platform === 'darwin' ? [] : ['-Wl,-mllvm,-import-hot-multiplier=3']

/**
 * Runs the program at `exe` once, where it can keep its constants at the
 * end of its own file ([image.h](./image.h)): on Linux. One whose constants
 * throw stays as it is, and throws as it starts.
 *
 * @type {(exe: string) => void}
 */
const keepConstants = exe => {
    if (process.platform !== 'linux') { return }
    const image = `${resolve(exe)}.image`
    const { status } = spawnSync(resolve(exe), { stdio: 'ignore', env: { ...process.env, FJS_IMAGE: image } })
    if (status === 0) { renameSync(image, exe) } else { rmSync(image, { force: true }) }
}

/**
 * Builds the program in `dir`: the time that each file took to compile, in
 * milliseconds, the longest first.
 *
 * @type {(dir: string, options?: BuildOptions) => Promise<readonly (readonly [string, number])[]>}
 */
export const build = async (dir, { cc = 'clang', out = join(dir, 'program'), jobs = availableParallelism(), flags = ['-O2'], lto = true, pgo } = {}) => {
    const units = readdirSync(dir).filter(x => isUnitName(x)).map(x => join(dir, x))
    if (units.length === 0) { throw new Error(`${dir}: no program.c`) }
    /** @type {readonly string[]} */
    const files = [...units, ...parts]
    const objects = files.map(x => join(dir, `${basename(x, '.c')}.${basename(cc)}.o`))
    /** Compiles and links to `exe`, with `more` flags, and `link` for the link alone, with LTO where `whole`. @type {(exe: string, more: readonly string[], link?: readonly string[], whole?: boolean) => Promise<readonly (readonly [string, number])[]>} */
    const make = async (exe, more, link = [], whole = lto) => {
        /** @type {readonly string[]} */
        const all = [...flags, ...(whole ? ltoFlags(cc, jobs) : []), ...more]
        /** @type {(readonly [string, number])[]} */
        const times = []
        // Each worker takes the next file until none is left.
        const left = files.entries()
        await Promise.all(Array.from({ length: Math.max(1, jobs) }, async () => {
            for (const [k, file] of left) {
                const start = performance.now()
                await run(cc, ['-std=gnu11', '-ffp-contract=off', '-w', ...base, ...all, `-I${dir}`, `-I${host}`, '-c', file, '-o', objects[k]])
                times.push([basename(file), performance.now() - start])
            }
        }))
        await run(cc, [...all, ...link, ...objects, '-o', exe, '-lm', '-lpthread'])
        keepConstants(exe)
        return times.sort(([, a], [, b]) => b - a)
    }
    if (pgo === undefined) { return make(out, []) }
    const clang = isClang(cc)
    const merge = clang ? toolOf(cc, 'llvm-profdata') : null
    if (clang && merge === null) { throw new Error(`${cc} finds no llvm-profdata, which --pgo takes`) }
    const counts = mkdtempSync(join(resolve(dir), 'pgo-'))
    try {
        const trained = join(counts, 'trained')
        // clang counts before the link, so its counting program needs no LTO; a profile tells what runs, so no function is made small
        await make(trained, ['-DFJSH_LARGE=', `-fprofile-generate=${counts}`], [], lto && !clang)
        // a copy of the process ends without writing what it counted
        const ran = spawnSync(trained, pgo, { encoding: 'utf8', env: { ...process.env, FJS_JOBS: '1' } })
        if (ran.status !== 0) { throw new Error(`the run that --pgo counts failed, ${ran.signal ?? ran.status}:\n${ran.stderr}`) }
        if (merge === null) { return await make(out, ['-DFJSH_LARGE=', `-fprofile-use=${counts}`]) }
        const merged = join(counts, 'merged.profdata')
        await run(merge, ['merge', '-o', merged, ...readdirSync(counts).filter(x => x.endsWith('.profraw')).map(x => join(counts, x))])
        return await make(out, ['-DFJSH_LARGE=', `-fprofile-use=${merged}`], lto ? profileLink : [])
    } finally {
        rmSync(counts, { recursive: true, force: true })
    }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2)
    /** The value of the option `name`, taken from the arguments. @type {(name: string) => string | undefined} */
    const option = name => {
        const k = args.indexOf(name)
        if (k < 0) { return undefined }
        const [, value] = args.splice(k, 2)
        if (value === undefined) { throw new Error(`${name} takes a value`) }
        return value
    }
    const cc = option('--cc')
    const out = option('--out')
    const jobs = option('--jobs')
    const pgoText = option('--pgo')
    const pgo = pgoText === undefined ? undefined : JSON.parse(pgoText)
    if (pgo !== undefined && !(pgo instanceof Array && pgo.every(x => typeof x === 'string'))) { throw new Error('--pgo takes a JSON array of strings, the arguments of the run to count') }
    const noLto = args.indexOf('--no-lto')
    if (noLto >= 0) { args.splice(noLto, 1) }
    if (jobs !== undefined && !(Number(jobs) >= 1)) { throw new Error('--jobs takes a number, 1 or more') }
    const [dir, ...flags] = args
    if (dir === undefined || dir.startsWith('-')) { throw new Error('usage: node fjs/ir/c/host/build.mjs DIR [--cc CC] [--out FILE] [--jobs N] [--no-lto] [--pgo ARGS] [FLAGS...]') }
    const start = performance.now()
    const times = await build(dir, { cc, out, jobs: jobs === undefined ? undefined : Number(jobs), flags: flags.length === 0 ? undefined : flags, lto: noLto < 0, pgo })
    console.log(JSON.stringify({ ms: performance.now() - start, files: times }))
}
