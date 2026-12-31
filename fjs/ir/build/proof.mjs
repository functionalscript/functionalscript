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
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contractFactory } from '../host/js/module.mjs'
import { assertOk } from '../../asserts/module.f.js'
import { readU32 } from '../../media/wasm/binary/parse/module.f.js'
import { fromSections, name as layoutName } from '../wasm/layout/module.f.js'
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

/** The builds of a program that the proofs run: of the stock strings, and of the narrow and wide ones, which are the default, as built and with the runtime's tests kept. */
const variants = /** @type {const} */ ([['--strings', 'stock'], [], ['--checked']])

/** Whether a build of `options` is of the stock strings. @type {(options: readonly string[]) => boolean} */
const isStock = options => options.join(' ').includes('--strings stock')

const node = `
const { run } = await import(${JSON.stringify(new URL('../../effects/node/module.mjs', import.meta.url).href)})
const { main } = await import(${JSON.stringify(new URL('../c/host/cli.f.js', import.meta.url).href)})
await run(options => main({ ...options, args: ['in.txt', 'd', './d/a.txt'] }))
`

/**
 * Why a loader from before the strings of units of one byte refuses a
 * module whose `fjs.layout` has the bytes `b`, or `null` where it takes it:
 * it read three numbers and took no byte after them, before it instantiated
 * the module, as [load.mjs](../l0/host/load.mjs) does still.
 *
 * @type {(b: readonly number[]) => string | null}
 */
const layoutBefore = b => {
    /** @type {(i: number, left: number) => number} */
    const past = (i, left) => left === 0 ? i : past(assertOk(readU32(b, i))[1], left - 1)
    return past(0, 3) === b.length ? null : 'fjs.layout: bytes after the third field'
}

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
    // A string of the program's data and one that the host admits into the heap are the same string where their
    // units are: `===` and `<` of the two, a property of a host's object by a key of the program's data, and the
    // host's reading of both, each against JavaScript's own.
    static: () => {
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const input = join(root, 'text.f.js')
            const output = join(root, 'text.wasm')
            // long literals, which are static blocks: plain, not ASCII, around the last unit of one byte and the
            // first of two, a lone surrogate of each half and a pair
            const texts = /** @type {const} */ ([
                'a long literal of the program',
                'caf\u00e9 \u0434\u043b\u0438\u043d\u043d\u0430\u044f \u0441\u0442\u0440\u043e\u043a\u0430',
                'the edge \u00fe\u00ff\u00ff of a byte',
                'the edge \u00ff\u0100\u0101 of a byte',
                'a lone \ud800 high half',
                'a lone \udc00 low half',
                'a pair \ud83d\ude00 of halves',
            ])
            /** A literal of the source with each unit that is not plain ASCII escaped. @type {(text: string) => string} */
            const quoted = text => `'${[...Array(text.length).keys()].map(k => text.charCodeAt(k))
                .map(u => u >= 0x20 && u < 0x7f ? String.fromCharCode(u) : `\\u${u.toString(16).padStart(4, '0')}`).join('')}'`
            writeFileSync(input, [
                ...texts.map((text, k) => `const t${k} = ${quoted(text)}`),
                `export const main = p => [p.o.aLongLiteralKeyOfIt, p.o.anotherLongKeyOfIt, p.x, ${texts.map((_, k) => `[p.x === t${k}, p.x < t${k}, t${k} < p.x, t${k}]`).join(', ')}]`,
                '',
            ].join('\n'))
            const o = /** @type {const} */ ({ anotherLongKeyOfIx: 1, aLongLiteralKeyOfIt: 7, aLongLiteralKeyOfIs: 2 })
            /** A text with its last unit moved by `d`. @type {(text: string, d: number) => string} */
            const moved = (text, d) => text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) + d)
            /** @type {readonly string[]} */
            const admitted = [
                ...texts.flatMap(text => [text, moved(text, 1), moved(text, -1), `${text}s`, text.slice(0, -1)]),
                // what differs from a literal in the unit at the edge or in the half alone
                'the edge \u00fe\u00ff\u0100 of a byte', 'the edge \u00ff\u00ff\u0101 of a byte', 'a lone \ud801 high half', 'a lone \udbff high half',
                'a lone \udfff low half', 'a pair \ud83d\ude01 of halves', 'a pair \ud83d of halves', 'a long literal of the progra\u0100', 'b', '',
            ]
            // with the stock strings, and with the narrow and wide ones, whose static blocks are narrow where every
            // unit fits a byte and wide elsewhere, and whose narrow blocks the host reads as they lie
            for (const options of variants) {
                succeeds(process.execPath, [at('./main.mjs'), 'build', input, output, '--target', 'wasm', ...options])
                const program = new WebAssembly.Module(readFileSync(output))
                // a module with the narrow strings says so, for a host that knows units of two bytes alone to refuse
                const [, asked] = fromSections(WebAssembly.Module.customSections(program, layoutName).map(b => [...new Uint8Array(b)]))
                assert.equal(asked[3], isStock(options) ? 2 : 1)
                const { exports: api, host } = loadProgram(contractFactory())(program)
                const main = /** @type {(x: bigint) => bigint} */ (api.main)
                for (const x of admitted) {
                    assert.deepEqual(host.take(main(host.own({ x, o }))), [7, undefined, x, ...texts.map(text => [x === text, x < text, text < x, text])], options.join(' '))
                }
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    // A program with no string literal of its own, whose narrow strings are all made as it runs from what the host
    // admits. A module says that it may answer units of one byte by the strings that it was composed with, and by no
    // literal, so a host from before those units refuses it as it loads it, with nothing instantiated, and takes the
    // stock strings, whose modules are what they were before. This host takes both, and refuses a width it does not know.
    compatible: () => {
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const input = join(root, 'made.f.js')
            const output = join(root, 'made.wasm')
            writeFileSync(input, 'export const main = p => [p.x + p.y, p.y + p.x, p.x]\n')
            for (const options of variants) {
                succeeds(process.execPath, [at('./main.mjs'), 'build', input, output, '--target', 'wasm', ...options])
                const bytes = readFileSync(output)
                const program = new WebAssembly.Module(bytes)
                const narrow = !isStock(options)
                const section = [...new Uint8Array(WebAssembly.Module.customSections(program, layoutName)[0])]
                assert.equal(layoutBefore(section), narrow ? 'fjs.layout: bytes after the third field' : null, options.join(' '))
                const { exports: api, host } = loadProgram(contractFactory())(program)
                const main = /** @type {(x: bigint) => bigint} */ (api.main)
                const [x, y] = ['a text of \u00ff', ' and another one']
                const made = main(host.own({ x, y }))
                assert.deepEqual(host.take(made), [x + y, y + x, x], options.join(' '))
                // the string that the program made has units of the width that the module may have
                const reader = /** @type {{ readonly [k: string]: (...xs: readonly (bigint | number)[]) => bigint | number }} */ (/** @type {unknown} */ (api))
                assert.equal(Number(reader['any.host_units'](reader['any.host_raw_item'](made, 0))) % 8, narrow ? 0 : 4, options.join(' '))
                if (narrow) {
                    // the same module with another number there, which is the last byte of the section
                    const place = bytes.indexOf(Buffer.from([...new TextEncoder().encode(layoutName), ...section])) + layoutName.length + section.length - 1
                    const other = Uint8Array.from(bytes, (b, k) => k === place ? 4 : b)
                    assert.throws(() => loadProgram(contractFactory())(new WebAssembly.Module(other)), error => String(error).includes('fjs.layout: strings of units of 4 bytes'))
                }
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    // A caught throw, with the narrow and wide strings. A host function that the program calls reads a literal,
    // a static narrow block, inside the call that then throws, and every later read answers the same text, also
    // after blocks of its size were made and freed. A narrow string that the program made before the throw is
    // abandoned, and the next call makes its own, which the host reads. An answer that the host took and holds is read
    // again after the throws and the calls as it was.
    recovery: () => {
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const input = join(root, 'throws.f.js')
            const output = join(root, 'throws.wasm')
            const seen = /** @type {const} */ ('a literal that a host reads')
            writeFileSync(input, [
                `const seen = '${seen}'`,
                "const literal = 'a narrow literal of the program'",
                "const wide = 'a wide literal \\u0100 of the program'",
                "const tail = 'literal that a host reads'",
                // the fourth is of the length of the literal that the host function reads
                "export const main = p => [p.see(seen), literal, wide, p.pad + tail, literal + p.x, p.fail ? p.o.none.deeper : p.x + literal]",
                '',
            ].join('\n'))
            for (const options of variants.slice(1)) {
                succeeds(process.execPath, [at('./main.mjs'), 'build', input, output, '--target', 'wasm', ...options])
                const { exports: api, host } = loadProgram(contractFactory())(new WebAssembly.Module(readFileSync(output)))
                const main = /** @type {(x: bigint) => bigint} */ (api.main)
                /** @type {readonly unknown[]} */
                let read = []
                const see = (/** @type {unknown} */ text) => { read = [...read, text]; return read.length }
                /** @type {(x: string) => readonly unknown[]} */
                const expected = x => ['a narrow literal of the program', 'a wide literal \u0100 of the program', `zz${seen.slice(2)}`, `a narrow literal of the program${x}`, `${x}a narrow literal of the program`]
                let calls = 0
                const held = main(host.own({ x: 'held \u00ff', pad: 'zz', fail: false, o: {}, see: () => 0 }))
                const heldWide = main(host.own({ x: 'held \u0100', pad: 'zz', fail: false, o: {}, see: () => 0 }))
                for (const h of [held, heldWide]) { host.take(h) }
                for (const x of ['first', 'wid\u0100', 'third', '']) {
                    // the throw comes first, so the first read of the literal is inside a call that is abandoned
                    assert.throws(() => main(host.own({ x, pad: 'zz', fail: true, o: {}, see })))
                    host.recover()
                    calls = calls + 2
                    assert.deepEqual(host.take(main(host.own({ x, pad: 'zz', fail: false, o: {}, see }))), [calls, ...expected(x)], options.join(' '))
                }
                assert.deepEqual(read, Array.from({ length: calls }, () => seen), options.join(' '))
                assert.deepEqual(host.read(held), [0, ...expected('held \u00ff')], options.join(' '))
                assert.deepEqual(host.read(heldWide), [0, ...expected('held \u0100')], options.join(' '))
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    // A host function that the program calls with two strings, of which the host reads the units, calls the
    // program again before it answers: the call inside makes strings, long ones that the memory grows for, and
    // the host reads them; then the outer call answers the same two strings, which the host reads again, from
    // the memory as it then is.
    reentry: () => {
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const input = join(root, 'again.f.js')
            const output = join(root, 'again.wasm')
            const outer = /** @type {const} */ ('a literal that a host reads twice')
            const other = /** @type {const} */ ('another narrow literal of the program')
            writeFileSync(input, [
                `const outer = '${outer}'`,
                `const other = '${other}'`,
                "const inner = p => [other + p.x, p.x + other, other, p.x + p.x, p.x + '\\u0100', p.x + '\\ud800']",
                'const run = (p, made) => [p.back(outer, made, other), made, outer, other]',
                "export const main = p => p.depth === 0 ? inner(p) : run(p, p.x + ' made in the program')",
                '',
            ].join('\n'))
            for (const options of variants) {
                succeeds(process.execPath, [at('./main.mjs'), 'build', input, output, '--target', 'wasm', ...options])
                const { exports: api, host } = loadProgram(contractFactory())(new WebAssembly.Module(readFileSync(output)))
                const main = /** @type {(x: bigint) => bigint} */ (api.main)
                const memory = /** @type {WebAssembly.Memory} */ (host.imports.memory)
                const long = 'y'.repeat(300_000)
                /** @type {readonly unknown[]} */
                let inside = []
                /** @type {readonly number[]} */
                let sizes = []
                const back = (/** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ c) => {
                    sizes = [...sizes, memory.buffer.byteLength]
                    // the program again, inside its own call of the host
                    inside = [...inside, host.take(main(host.own({ depth: 0, x: long })))]
                    sizes = [...sizes, memory.buffer.byteLength]
                    return `${a}|${b}|${c}`
                }
                for (const x of ['first', 'wid\u0100', 'third']) {
                    const made = `${x} made in the program`
                    assert.deepEqual(host.take(main(host.own({ depth: 1, x, back }))), [`${outer}|${made}|${other}`, made, outer, other], options.join(' '))
                    assert.deepEqual(inside.at(-1), [other + long, long + other, other, long + long, `${long}\u0100`, `${long}\ud800`], options.join(' '))
                }
                // the memory grew inside the first call inside, after the host's first read of the outer strings
                assert.equal(sizes[1] > sizes[0], true, options.join(' '))
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    // The program of strings ([texts.f.js](../c/host/texts.f.js)) writes what it writes on Node in each build of
    // each C compiler: literals of both forms, of a letter past Latin-1 and of a lone surrogate, strings made of
    // them and of the arguments that the host admits, each one's units, `===`, `<` and a property's key across
    // the forms, and each text read by the host twice.
    texts: () => {
        if (compilers.length === 0) { return }
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const dir = join(root, 'c')
            const args = /** @type {const} */ (['a narrow literal', ' of a wide \u0100 kind'])
            const script = `
const { run } = await import(${JSON.stringify(new URL('../../effects/node/module.mjs', import.meta.url).href)})
const { main } = await import(${JSON.stringify(new URL('../c/host/texts.f.js', import.meta.url).href)})
await run(options => main({ ...options, args: ${JSON.stringify(args)} }))
`
            /** @type {(command: string, args: readonly string[]) => readonly unknown[]} */
            const ran = (command, given) => {
                const { status, stdout, stderr } = spawnSync(command, given, { encoding: 'utf8', cwd: root })
                return [status, stdout, stderr]
            }
            const expected = ran(process.execPath, ['--input-type=module', '-e', script])
            assert.equal(expected[0], 5)
            // the lines are there: the units of a lone surrogate, and a key of each form
            for (const line of ['high: 18: 97 32 108 111 110 101 32 55296 ', 'keys: 1 1 1 1 2 2 3 3 \n']) { assert.equal(String(expected[1]).includes(line), true, line) }
            /** @type {readonly string[]} */
            let sources = []
            for (const options of variants) {
                rmSync(dir, { recursive: true, force: true })
                succeeds(process.execPath, [at('./main.mjs'), 'build', at('../c/host/texts.f.js'), dir, '--units', '4', ...options])
                sources = [...sources, readdirSync(dir).filter(name => name.startsWith('program')).toSorted().map(name => readFileSync(join(dir, name), 'utf8')).join('')]
                for (const cc of compilers) {
                    succeeds('make', ['-s', '-j4', `CC=${cc}`, ...(cc === 'clang' ? ['LTO='] : [])], dir)
                    assert.deepEqual(ran(join(dir, 'program'), args), expected, `${cc} ${options.join(' ')}`)
                    succeeds('make', ['-s', 'clean'], dir)
                }
            }
            // the builds are three programs, not one
            assert.equal(new Set(sources).size, variants.length)
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    make: () => {
        if (compilers.length === 0) { return }
        const root = mkdtempSync(join(tmpdir(), 'fjs-ir-build-'))
        try {
            const dir = join(root, 'c')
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
            // with the stock strings, and with the narrow and wide ones, as built and with the runtime's tests kept
            for (const options of variants) {
                rmSync(dir, { recursive: true, force: true })
                succeeds(process.execPath, [at('./main.mjs'), 'build', at('../c/host/cli.f.js'), dir, '--units', '4', ...options])
                for (const cc of compilers) {
                    // LTO of clang takes lld, which a machine may not have.
                    succeeds('make', ['-s', '-j4', `CC=${cc}`, ...(cc === 'clang' ? ['LTO='] : [])], dir)
                    assert.deepEqual(ran(join(dir, 'program'), ['in.txt', 'd', './d/a.txt']), expected, `${cc} ${options.join(' ')}`)
                    succeeds('make', ['-s', 'clean'], dir)
                }
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
}
