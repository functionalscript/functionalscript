/**
 * Host proof of the [C host](./host.c): a program of FunctionalScript,
 * lowered over the runtime, written as C with its `program.h`, and built
 * with the host and a driver by each of clang and gcc that the machine has,
 * at `-O2`. The driver admits each case's arguments, calls the program and
 * writes its answer by `fjs_write`, which must be what [`written`](./text/module.f.js)
 * writes of the answer of the same functions as JavaScript runs them; and a
 * module whose constant throws while `fjs_init` runs, where the host reads
 * the value thrown, as the JavaScript loader does (#4924). The CLI program
 * [`cli.f.js`](./cli.f.js), built with the effect runner and `main`, writes
 * what Node's runner writes of it, in files and on its streams, and exits
 * with the same code (milestone M2), and so does
 * [`failures.f.js`](./failures.f.js), whose file commands fail in each way
 * that a path can, and [`tasks.f.js`](./tasks.f.js), whose work copies of
 * the process share; a program that recurses past its stack says so. A
 * machine with neither compiler, or Windows, runs nothing here.
 *
 * @module
 */

import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { assertOk } from '../../../asserts/module.f.js'
import { runNodeEffect } from '../../../effects/node/module.mjs'
import { resolve } from '../../../compiler/edag/module.f.js'
import { toFast } from '../../../edag/to_fast/module.f.js'
import { lower, lowerMade } from '../../from_fast/module.f.js'
import { errorTable } from '../../from_fast/link/module.f.js'
import { readL1 } from '../../from_fast/bundle/module.mjs'
import { l1Runtime, l1Whole, sourceOf } from '../../from_fast/testlib.f.js'
import { valueExport } from '../../from_fast/values/module.f.js'
import { cChecked, readyOf } from '../../pipeline/module.f.js'
import { emit, emitUnits, exportName, header } from '../module.f.js'
import { pack } from '../../runtime/string/short.f.js'
import { warnings } from '../compilers.mjs'
import { build, hasLto } from './build.mjs'
import { hostCodes } from './embedded/module.f.js'
import { admitted, written } from './text/module.f.js'

/** What the C emitter reads of a module. */
const readyC = readyOf(cChecked)

/** The compilers of the machine: clang and gcc, where each answers `--version`. */
const compilers = process.platform === 'win32' ? [] : ['clang', 'gcc'].filter(cc => spawnSync(cc, ['--version']).status === 0)

/** The program, as text that the lowering reads, every value of `any`. */
const source = [
    '/** @type {(x: any) => any} */',
    'export const echo = x => x',
    '/** @type {(a: any, b: any) => any} */',
    'export const plus = (a, b) => a + b',
    '/** @type {(o: any) => any} */',
    'export const fields = o => o.x * o.y',
    '/** @type {(a: any) => any} */',
    'export const second = a => a[1]',
    '/** @type {(a: any) => any} */',
    'export const count = a => a.length',
    // Exports of the names that the host's own statics have after their prefix.
    'export const alphabet = x => x',
    'export const of_heap = x => x',
    '/** @type {(a: any, b: any) => any} */',
    'export const power = (a, b) => a ** b',
    '',
].join('\n')

/** The same functions, as JavaScript runs them. @type {Record<string, (...xs: any[]) => unknown>} */
const twins = {
    echo: x => x,
    plus: (a, b) => a + b,
    fields: o => o.x * o.y,
    second: a => a[1],
    count: a => a.length,
    alphabet: x => x,
    of_heap: x => x,
    power: (a, b) => a ** b,
}

/** Each case: a function and its arguments, which the host admits. @type {readonly (readonly [string, readonly unknown[]])[]} */
const cases = [
    ['echo', [1.5]],
    ['echo', [-0]],
    ['echo', [NaN]],
    ['echo', ['hi']],
    ['echo', ['']],
    ['echo', [-5n]],
    ['echo', [1n << 60n]],
    ['echo', [-(1n << 62n)]],
    ['plus', [2, 3]],
    ['plus', ['a', 'b']],
    // Each length of a short string that the runtime packs, and one past them.
    ['plus', ['', '']],
    ['plus', ['a', '']],
    ['plus', ['ab', 'c']],
    ['plus', ['ab', 'cd']],
    ['plus', ['abc', 'de']],
    ['plus', ['abc', 'def']],
    ['plus', ['abcd', 'efg']],
    ['plus', ['ab$_', '09Zz']],
    ['plus', ['a b!', 'cdef']],
    ['plus', ['abcd', 'efghi']],
    ['plus', [1n << 50n, 1n << 50n]],
    ['plus', [1n << 62n, 1n << 62n]],
    ['fields', [{ x: 2, y: 3 }]],
    ['second', [[1, 'x', 3]]],
    ['count', [[1, 2, 3]]],
    ['count', ['abcd']],
    ['alphabet', ['$_']],
    ['of_heap', ['long enough']],
    // The host's `pow`, of exact powers, since the last bits of others are the platform's, and the cases where C's answers 1 and JavaScript NaN.
    ['power', [2, 10]],
    ['power', [4, -0.5]],
    ['power', [1, NaN]],
    ['power', [NaN, 0]],
    ['power', [1, Infinity]],
    ['power', [-1, -Infinity]],
    ['power', [-8, 1 / 3]],
    ['power', [3n, 40n]],
]

/**
 * Short strings of each pattern, whose bits `fjs_write` reads as their
 * units, whether or not the runtime makes them: their bits as the string
 * module packs them.
 *
 * @type {readonly (readonly [string, bigint])[]}
 */
const shorts = ['', 'a', '\u00e9\u4e2d', 'abc', 'abcd', 'abcde', 'abcdef', 'abcdefg', 'ab$_09Zz'].map(v => {
    const packed = assertOk(pack(Array.from({ length: v.length }, (_, k) => v.charCodeAt(k))))
    return /** @type {const} */ ([v, packed])
})

/** The host's files beside `host.c` of a CLI program. @type {readonly string[]} */
const cli = ['host.c', 'effects.c', 'copies.c', 'image.c', 'main.c']

/** The runtime that a program lowers over, L1 lowered in it, as the benchmark's programs are. */
const runtimeOf = () => {
    const l1 = assertOk(readL1())
    const errorsText = readFileSync(new URL('../../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8')
    const errors = assertOk(errorTable(assertOk(sourceOf(errorsText)).fast))
    return { ...l1Runtime(errors), l1: assertOk(lower(l1Whole, l1Runtime(errors))(l1.fast, l1.imports)), paged: true, copies: true }
}

/** The module of the text `text`, lowered over the runtime as the benchmark's programs are, with the strings of the name. @type {(text: string, strings?: 'stock' | 'narrow') => import('../../pipeline/types.ts').Ready} */
const program = (text, strings = 'stock') => {
    const { fast, imports } = assertOk(sourceOf(text))
    return assertOk(readyC(assertOk(lower({}, { ...runtimeOf(), strings })(fast, imports))))
}

/** The program of the module file `path` and what it imports, as compiler-wasm.mjs lowers the compiler. @type {(path: string) => Promise<import('../../pipeline/types.ts').Ready>} */
const programOf = async path => {
    const fast = assertOk(toFast(assertOk(await runNodeEffect(resolve(path)))))
    return assertOk(readyC(assertOk(lowerMade({}, { ...runtimeOf(), d1: {} })(fast)).module))
}

/** What Node's runner does with the CLI program `path` and `args`, in `cwd`: its exit code and what it writes. @type {(path: string, args: readonly string[], cwd: string) => readonly [number | null, string, string]} */
const onNode = (path, args, cwd) => {
    const at = (/** @type {string} */ x) => new URL(x, import.meta.url).href
    const code = [
        `const { runNodeEffect } = await import(${JSON.stringify(at('../../../effects/node/module.mjs'))})`,
        `const { exitCode } = await import(${JSON.stringify(at('../../../effects/node/module.f.js'))})`,
        `const { main } = await import(${JSON.stringify(path)})`,
        "const r = await runNodeEffect(main({ args: JSON.parse(process.env.FJS_ARGS), env: {}, std: {}, packageRoot: '.', engine: 'node' }))",
        'process.exitCode = exitCode(r)',
    ].join('\n')
    const ran = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd, env: { ...process.env, FJS_ARGS: JSON.stringify(args) } })
    return [ran.status, ran.stdout, ran.stderr]
}

/** A directory for the CLI program: a text file, and a directory with files, two whose UTF-16 order is not that of their UTF-8, and a directory in it. @type {(dir: string) => void} */
const tree = dir => {
    rmSync(join(dir, 'work'), { recursive: true, force: true })
    mkdirSync(join(dir, 'work', 'd', 'sub'), { recursive: true })
    writeFileSync(join(dir, 'work', 'in.txt'), 'first line\nsecond\nthird\n')
    // directories whose order by their names is not that of the paths below them
    for (const name of ['e', 'e!', 'sub/deep']) { mkdirSync(join(dir, 'work', 'd', name)); writeFileSync(join(dir, 'work', 'd', name, 'in.txt'), '') }
    // names that are no UTF-8, which Linux takes: a sequence cut short, a surrogate, an overlong form and a stray byte
    const bytes = process.platform === 'linux' ? [[0xe2, 0x82], [0xf0, 0x9f, 0x98, 0x61], [0xed, 0xa0, 0x80], [0xc0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xff, 0x62]] : []
    for (const name of bytes) { writeFileSync(Buffer.concat([Buffer.from(join(dir, 'work', 'd', 'x')), Buffer.from(name)]), '') }
    // a link of a plain name to a file that has each printable character of ASCII in its name
    const ascii = String.fromCharCode(...Array.from({ length: 95 }, (_, k) => 32 + k)).replace('/', '')
    writeFileSync(join(dir, 'work', 'd', ascii), '')
    symlinkSync(`d/${ascii}`, join(dir, 'work', 'ascii.txt'))
    // a link of a plain name to one of them, whose real path is no UTF-8
    if (bytes.length > 0) { symlinkSync(Buffer.concat([Buffer.from('d/x'), Buffer.from([0xff, 0x62])]), join(dir, 'work', 'bytes.txt')) }
    for (const name of ['a.txt', 'b c.txt', 'b%20c.txt', 'é.txt', '\ue000.txt', '\u{1f600}.txt']) { writeFileSync(join(dir, 'work', 'd', name), '') }
}

/**
 * The arguments of each run of the CLI program: a file, a directory and a
 * specifier, which are there or missing, or spelled as a URL spells them;
 * `@` is the path of the working directory.
 *
 * @type {readonly (readonly string[])[]}
 */
const cliRuns = [
    ['none.txt', 'd', './d/a.txt'],
    ['in.txt', 'none', './d/a.txt'],
    ...['.', './', 'd/', './/d/sub/../', '../work/d', 'd/../../work', '@', '/@/d', '//@/./d/', '@/d/../../work/d'].map(x => ['in.txt', x, './d/a.txt']),
    ['./d/..//in.txt', 'd', './d/a.txt'],
    ['in.txt', 'd', './bytes.txt'],
    ['in.txt', 'd', './ascii.txt'],
    ['in.txt/', 'd', './d/a.txt'],
    ...[
        './d/a.txt', 'd/a.txt', './d/b c.txt', './d/b%20c.txt', './d/b%2520c.txt', './d/%C3%A9.txt', './d/é.txt',
        './d/sub/%2E%2e/./a.txt', './bad%/../d/a.txt', './d//../d/a.txt', './d/sub/..', '',
        './none', './d/a%2Fb', './d/a%5Cb', './d/a%3Ab', './d/a%00', './d/a%zz', './d/a%4', './d/%FF', './d/a.txt?q', './d/a.txt#h',
        '//d/a.txt', '///none', '////none//a.txt', '/none/a.txt', 'node:fs',
    ].map(x => ['in.txt', 'd', x]),
]

/**
 * The paths that `failures.f.js` runs its commands on: missing, through a
 * file, a link to itself or to nothing, too long, spelled with more slashes
 * and dots than they need, and, on Linux, those of `/proc`, which makes no
 * directory.
 *
 * @type {readonly string[]}
 */
const failingPaths = [
    'f/x', 'none', 'more/x/y', 'in.txt', 'in.txt/', 'in.txt//', 'in.txt/x', 'in.txt/x/y', 'd', 'd/', 'd/new/', 'd/a//b/./c/', 'd/q/../r',
    '', '.', '/', 'd/.', 'd/..', './n/./m', 'n/../k/l', 'd//w///z//', '../work/d/k/m',
    'loop', 'loop/', 'loop/x', 'gone', 'gone/x', 'gone/x/y', 'link', 'link/x', 'link/../t/u',
    'n'.repeat(300), `d/${'n'.repeat(300)}/x`, "it's", 'a\\b', '\u00e9\u{1f600}',
    ...process.platform === 'linux' ? ['/dev/full/x', '/dev/null', '/proc/none', '/proc/none/x', '/proc//none//x/y', '/proc/version', '/proc/version/x'] : [],
]

/** The driver: each case's arguments admitted and rooted, its answer written on a line, a trap's text where it traps. */
const driver = [
    '#include "host.h"',
    'int main(void) {',
    '    static sigjmp_buf top;',
    '    fjs_catch = &top;',
    '    if (sigsetjmp(top, 1) != 0) { printf("trap: %s\\n", fjs_trap_reason); return 0; }',
    '    fjs_start();',
    '    fjs_init();',
    ...cases.flatMap(([name, args], k) => [
        `    uint64_t a${k}[] = { ${args.map(admitted).join(', ')} };`,
        `    for (int j = 0; j < ${args.length}; j++) { fjs_root(a${k}[j]); }`,
        `    fjs_write(stdout, fjs_${name}(${args.map((_, j) => `a${k}[${j}]`).join(', ')}));`,
        '    printf("\\n");',
    ]),
    ...shorts.map(([, b]) => `    fjs_write(stdout, UINT64_C(0x${b.toString(16)})); printf("\\n");`),
    '    return 0;',
    '}',
    '',
].join('\n')

/** A module whose constant throws while `fjs_init` runs: L1's `TypeError`, a string. */
const throwing = [
    'const nothing = undefined',
    'const bad = nothing.x',
    '/** @type {() => any} */',
    'export const read = () => bad',
    '',
].join('\n')

/** A driver that writes what `fjs_init` threw, or the trap's text where nothing waits. */
const initDriver = [
    '#include "host.h"',
    'int main(void) {',
    '    static sigjmp_buf top;',
    '    fjs_catch = &top;',
    '    if (sigsetjmp(top, 1) != 0) {',
    '        uint64_t v;',
    '        if (sigsetjmp(top, 1) == 0 && fjs_thrown(&v)) { printf("throw "); fjs_write(stdout, v); printf("\\n"); }',
    '        else { printf("trap: %s\\n", fjs_trap_reason); }',
    '        return 0;',
    '    }',
    '    fjs_start();',
    '    fjs_init();',
    '    printf("no throw\\n");',
    '    return 0;',
    '}',
    '',
].join('\n')

/** A function that throws a string of the heap, made as it runs, and one that a host calls after it. */
const throwingCall = [
    '/** @type {(x: any) => any} */',
    "export const fail = x => { throw x + 'defghijklmn' }",
    '/** @type {(x: any) => any} */',
    "export const after = x => x + 'nopqrstuvwxyz'",
    '',
].join('\n')

/**
 * A driver that calls `fail` twice, and between the calls makes another
 * string of the heap, which would take the place of a value thrown that the
 * recover freed.
 */
const callDriver = [
    '#include "host.h"',
    'static sigjmp_buf top;',
    'static void thrown(void) {',
    '    uint64_t v;',
    '    if (sigsetjmp(top, 1) == 0) { fjsx_fail(fjs_string_ascii("abc")); printf("no throw\\n"); return; }',
    '    if (sigsetjmp(top, 1) != 0 || !fjs_thrown(&v)) { printf("trap: %s\\n", fjs_trap_reason); return; }',
    '    uint64_t other = fjs_after(fjs_string_ascii("klm"));',
    '    fjs_write(stdout, v); printf("\\n");',
    '    fjs_write(stdout, other); printf("\\n");',
    '}',
    'int main(void) {',
    '    fjs_catch = &top;',
    '    if (sigsetjmp(top, 1) != 0) { printf("trap: %s\\n", fjs_trap_reason); return 0; }',
    '    fjs_start();',
    '    fjs_init();',
    '    thrown();',
    '    thrown();',
    '    return 0;',
    '}',
    '',
].join('\n')

/** A program that answers the string that it is given. */
const echoing = ['/** @type {(x: any) => any} */', 'export const echo = x => x', ''].join('\n')

/**
 * A driver with the host in it, whose `host_units` is moved by `shift`
 * bytes: for each shift but those of the two widths, a string that the host
 * reads, one of no units among them, and one that it writes, and each is
 * refused; and a written one that says units of one byte.
 */
const forgedDriver = [
    '#include "program.h"',
    'static uint32_t shift;',
    'static uint32_t forged(uint64_t s) { return fjsx_any_2e_host_5f_units(s) + shift; }',
    '#define fjsx_any_2e_host_5f_units forged',
    '#include "host.c"',
    'static sigjmp_buf top;',
    'int main(void) {',
    '    static const uint16_t units[] = { 97, 98, 99, 100, 101, 102, 103, 104, 105, 0x100 };',
    '    static uint64_t v[2];',
    '    static uint32_t at, k;',
    '    fjs_catch = &top;',
    '    fjs_start();',
    '    fjs_init();',
    '    v[0] = fjs_string(units, 10);',
    '    v[1] = fjs_string(units, 0);',
    '    for (at = 1; at < 8; at++) {',
    '        for (k = 0; k < 4; k++) {',
    '            shift = at;',
    '            if (sigsetjmp(top, 1) != 0) { printf("%u %u: %s\\n", at, k, fjs_trap_reason); continue; }',
    '            if (k < 2) { uint16_t buffer[8]; fjshost_text t; fjs_units(v[k], buffer, &t); }',
    '            else { fjs_string(units, k == 2 ? 10 : 0); }',
    '            printf("%u %u: taken\\n", at, k);',
    '        }',
    '    }',
    '    return 0;',
    '}',
    '',
].join('\n')

/** Exports that are values: one that the program computes, and a function with a rest parameter. */
const valued = [
    'const twice = x => x + x',
    "export const word = twice('ab')",
    '/** @type {(...a: readonly any[]) => any} */',
    'export const count = (...a) => a.length',
    '',
].join('\n')

/** The C function that answers the value of the export `k`. @type {(k: string) => string} */
const valueName = k => exportName(valueExport(k))

/** A driver that writes the one, and what the other, a function value of the program, answers three arguments. */
const valuedDriver = [
    '#include "host.h"',
    'int main(void) {',
    '    static sigjmp_buf top;',
    '    fjs_catch = &top;',
    '    if (sigsetjmp(top, 1) != 0) { printf("trap: %s\\n", fjs_trap_reason); return 0; }',
    '    fjs_start();',
    '    fjs_init();',
    `    fjs_write(stdout, ${valueName('word')}()); printf("\\n");`,
    '    uint64_t items[] = { fjs_number(1), fjs_number(2), fjs_number(3) };',
    `    fjs_write(stdout, ${exportName('any.host_call')}(${valueName('count')}(), fjs_array(3, items))); printf("\\n");`,
    '    return 0;',
    '}',
    '',
].join('\n')

/**
 * Builds `checked` with the C files `mains` written beside it and the
 * host's files `parts`, `host.c` among them where no main has it in itself, by each compiler, in a directory of its own, and
 * answers what `f` answers of each program and the directory, which is then
 * removed.
 *
 * @type {<T>(checked: import('../../pipeline/types.ts').Ready, mains: readonly (readonly [string, string])[], parts: readonly string[], f: (exe: string, dir: string, cc: string) => T) => readonly T[]}
 */
const builds = (checked, mains, parts, f) => {
    const host = new URL('./', import.meta.url).pathname
    const dir = mkdtempSync(join(tmpdir(), 'fjs-c-host-'))
    try {
        writeFileSync(join(dir, 'program.c'), assertOk(emit(checked)))
        writeFileSync(join(dir, 'program.h'), assertOk(header(checked, hostCodes)))
        for (const [name, text] of mains) { writeFileSync(join(dir, name), text) }
        return compilers.map(cc => {
            const exe = join(dir, cc)
            /** @type {readonly string[]} */
            const files = [join(dir, 'program.c'), ...parts.map(x => join(host, x)), ...mains.map(([name]) => join(dir, name))]
            const built = spawnSync(cc, ['-std=gnu11', '-O2', '-ffp-contract=off', ...warnings(cc), `-I${dir}`, `-I${host}`, ...files, '-o', exe, '-lm', '-lpthread'], { encoding: 'utf8' })
            assert.equal(built.status, 0, built.stderr)
            return f(exe, dir, cc)
        })
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

/** What each build of `checked` with the host and `main` writes. @type {(checked: import('../../pipeline/types.ts').Ready, main: string, parts?: readonly string[]) => readonly string[]} */
const runs = (checked, main, parts = ['host.c']) => builds(checked, [['main.c', main]], parts, exe => {
    const ran = spawnSync(exe, [], { encoding: 'utf8' })
    assert.equal(ran.status, 0, ran.stderr)
    return ran.stdout
})

export const proof = {
    answers: () => {
        if (compilers.length === 0) { return }
        const expected = [...cases.map(([name, args]) => written(twins[name](...args))), ...shorts.map(([v]) => written(v))]
        runs(program(source), driver).forEach((out, c) => {
            const lines = out.split('\n')
            cases.forEach(([name, args], k) => assert.equal(lines[k], expected[k], `${compilers[c]}: ${name}(${args.map(String).join(', ')})`))
            shorts.forEach(([v], k) => assert.equal(lines[cases.length + k], expected[cases.length + k], `${compilers[c]}: the short string ${JSON.stringify(v)}`))
        })
    },
    // The native admission of signed magnitudes must answer the same raw word, including zero.
    bigintWords: () => {
        if (compilers.length === 0) { return }
        const main = [
            '#include "host.h"',
            'static void show(uint64_t v) { fjs_write(stdout, v); printf("\\n"); fjsx_any_2e_forget(v); }',
            'int main(void) {',
            '    fjs_start(); fjs_init();',
            '    const uint32_t zero[] = { 0, 0, 0 };',
            '    const uint32_t one[] = { 1, 0, 0 };',
            '    const uint32_t most[] = { 0xffffffff, 0x7ffff, 0 };',
            '    const uint32_t past[] = { 0, 0x80000 };',
            '    for (int s = 0; s < 2; s++) {',
            '        show(fjs_bigint(s, NULL, 0));',
            '        show(fjs_bigint(s, zero, 3));',
            '        show(fjs_bigint(s, one, 3));',
            '        show(fjs_bigint(s, most, 3));',
            '        show(fjs_bigint(s, past, 2));',
            '    }',
            '    show(fjs_bigint_i64(0));',
            '    show(fjs_bigint_i64(-1));',
            '    show(fjs_bigint_i64(INT64_MIN));',
            '    return 0;',
            '}',
            '',
        ].join('\n')
        const expected = [
            'bits 7ff0000000000001', 'bits 7ff0000000000001',
            'bits 7ff0000000000003', 'bits 7fffffffffffffff',
            'bigint + 00080000 00000000',
            'bits 7ff0000000000001', 'bits 7ff0000000000001',
            'bits fff0000000000003', 'bits ffffffffffffffff',
            'bigint - 00080000 00000000',
            'bits 7ff0000000000001', 'bits fff0000000000003', 'bigint - 80000000 00000000',
            '',
        ].join('\n')
        runs(program(source), main).forEach((out, c) => assert.equal(out, expected, compilers[c]))
    },
    // M2: a small CLI program gives the same output and exit code as on Node, a failed command too, and a stack overflow says so.
    cli: async () => {
        if (compilers.length === 0) { return }
        const path = new URL('./cli.f.js', import.meta.url).href
        const checked = await programOf(fileURLToPath(path))
        // as the compiler is built: several translation units, each compiled on its own
        const root = mkdtempSync(join(tmpdir(), 'fjs-c-cli-'))
        try {
            const dir = join(root, 'units')
            mkdirSync(dir)
            for (const [name, text] of [...assertOk(emitUnits(checked, false, 4)).files, /** @type {const} */ (['program.h', assertOk(header(checked, hostCodes))])]) { writeFileSync(join(dir, name), text) }
            for (const cc of compilers) {
                const exe = join(root, cc)
                await build(dir, { cc, out: exe, lto: hasLto(cc) })
                const work = join(root, 'work')
                for (const run of cliRuns) {
                    const args = run.map(x => x.replaceAll('@', work))
                    tree(root)
                    const expected = onNode(path, args, work)
                    tree(root)
                    const ran = spawnSync(exe, args, { encoding: 'utf8', cwd: work })
                    assert.deepEqual([ran.status, ran.stdout, ran.stderr], expected, `${cc} ${args.join(' ')}`)
                }
                // A stream that takes no bytes ends the run, whose exit code says so.
                if (existsSync('/dev/full')) {
                    const full = openSync('/dev/full', 'w')
                    try {
                        const ran = spawnSync(exe, ['in.txt', 'd', './d/a.txt'], { encoding: 'utf8', cwd: work, stdio: ['ignore', full, 'pipe'] })
                        assert.deepEqual([ran.status, ran.stderr], [1, 'fjs: trap: effects: write to stdout failed\n'], cc)
                    } finally {
                        closeSync(full)
                    }
                }
            }
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    },
    // Each file command gives the code and the message of Node's runner for a path that it refuses.
    failures: async () => {
        if (compilers.length === 0) { return }
        const path = new URL('./failures.f.js', import.meta.url).href
        const checked = await programOf(fileURLToPath(path))
        builds(checked, [], cli, (exe, dir, cc) => {
            const work = join(dir, 'work')
            // links to nothing, to themselves and to directories, one of them the link's own, into which a recursive `readdir` goes until the system refuses
            const links = () => {
                tree(dir)
                for (const name of ['c', 'h']) { mkdirSync(join(work, name)) }
                for (const [name, target] of [['loop', 'loop'], ['gone', 'missing'], ['link', 'd'], ['c/up', '.'], ['h/to', '../d']]) { symlinkSync(target, join(work, name)) }
                // names that are no UTF-8, which Node lists below as it does any other; macOS makes no such file
                if (process.platform === 'linux') {
                    const odd = Buffer.concat([Buffer.from(join(work, 'odd', 'in-')), Buffer.from([0xff])])
                    mkdirSync(odd, { recursive: true })
                    writeFileSync(Buffer.concat([odd, Buffer.from('/x')]), '')
                }
            }
            // a directory that a user may list and not search, so no entry's own metadata is read
            const listed = join(work, 'd')
            // a device that is full, which a read never ends of
            const full = existsSync('/dev/full') ? /** @type {const} */ ([['writeFile', '/dev/full'], ['writeUtf8File', '/dev/full'], ['writeBytes', '/dev/full']]) : []
            const recursive = /** @type {const} */ (['readdir recursive', 'd', '.', './d/', 'd/../d', 'd/sub', 'd/sub/deep', 'none', 'in.txt', 'loop', 'link', 'odd', ''])
            const renamed = /** @type {const} */ (['rename', 'none', 'in.txt/x', 'd', 'd/sub', 'in.txt', 'd/e', 'loop', 'gone', 'link/a.txt', '', 'n'.repeat(300)])
            const made = /** @type {const} */ (['new', 'new', 'd', 'd/new', 'loop', 'gone', 'link', 'in.txt/x'])
            const removed = /** @type {const} */ (['rm', 'd', '', 'in.txt/', 'in.txt/x', 'none', 'link', 'link/', 'loop', 'loop/x', 'n'.repeat(300), '.', 'in.txt'])
            for (const [mode, args] of /** @type {const} */ ([[0o755, ['all', ...failingPaths]], [0o755, removed], [0o755, recursive], [0, ['readdir recursive', 'h', 'h/', './h/.']], [0o755, renamed], [0o755, ['writeExclusive', ...made]], [0o755, ['createExclusive', ...made]], [0o755, ['now', '']], [0o755, ['randomInt', '']], ...full.map(x => /** @type {const} */ ([0o755, x])), [0o444, ['readdir', 'd', '.']]])) {
                links()
                chmodSync(listed, mode)
                const [status, out, err] = onNode(path, args, work)
                assert.equal(status, 0, err)
                chmodSync(listed, 0o755)
                links()
                chmodSync(listed, mode)
                const ran = spawnSync(exe, args, { encoding: 'utf8', cwd: work })
                chmodSync(listed, 0o755)
                assert.deepEqual([ran.status, ran.stdout.split('\n'), ran.stderr], [status, out.split('\n'), err], cc)
            }
        })
    },
    // A directory whose read stops before its end and a file whose close fails are errors, not successes.
    faults: async () => {
        if (compilers.length === 0) { return }
        const checked = await programOf(fileURLToPath(new URL('./failures.f.js', import.meta.url).href))
        // a `readdir` and a `close` of the program's own, which the host calls in place of the library's
        const faults = [
            '#include <dirent.h>',
            '#include <errno.h>',
            '#include <stddef.h>',
            '#include <unistd.h>',
            'struct dirent *readdir(DIR *d) { (void)d; errno = EIO; return NULL; }',
            'int close(int fd) { (void)fd; errno = EIO; return -1; }',
            '',
        ].join('\n')
        const names = /** @type {const} */ (['readdir', 'writeFile', 'writeBytes', 'readFile', 'readBytes', 'readWhole', 'writeUtf8File', 'writeExclusive', 'createExclusive'])
        builds(checked, [['faults.c', faults]], cli, (exe, dir, cc) => {
            for (const name of names) {
                // an exclusive one takes a name that is not there
                const ran = spawnSync(exe, [name, name === 'readdir' ? '.' : name.endsWith('Exclusive') ? `${cc}.${name}` : 'out'], { encoding: 'utf8', cwd: dir })
                const call = name === 'readdir' ? "scandir '.'" : 'close'
                assert.deepEqual([ran.status, ran.stdout, ran.stderr], [0, `${name} EIO: EIO: i/o error, ${call}\n`, ''], cc)
                // a write of a text that fails leaves no file
                if (name === 'writeUtf8File') { assert.equal(existsSync(join(dir, 'out')), false, cc) }
            }
        })
    },
    // `writeExclusive` holds its chunks in their order, and one that fails leaves no file, as a limit of no bytes makes it.
    exclusive: async () => {
        if (compilers.length === 0) { return }
        const checked = await programOf(fileURLToPath(new URL('./failures.f.js', import.meta.url).href))
        builds(checked, [], cli, (exe, dir, cc) => {
            const [whole, none] = [`${cc}.whole`, `${cc}.none`]
            assert.equal(spawnSync(exe, ['writeExclusive', whole], { encoding: 'utf8', cwd: dir }).stdout, 'writeExclusive ok\n', cc)
            assert.equal(readFileSync(join(dir, whole), 'utf8'), 'xyz', cc)
            const ran = spawnSync('sh', ['-c', 'trap "" XFSZ; ulimit -f 0; exec "$0" writeExclusive "$1"', exe, none], { encoding: 'utf8', cwd: dir })
            assert.deepEqual([ran.status, ran.stdout, ran.stderr], [0, 'writeExclusive EFBIG: EFBIG: file too large, write\n', ''], cc)
            assert.equal(existsSync(join(dir, none)), false, cc)
        })
    },
    // What a function throws comes back from `sandbox` and `catch` while the other steps keep their values, and children start, end and fail to start, as Node has it.
    caught: async () => {
        if (compilers.length === 0) { return }
        const path = new URL('./caught.f.js', import.meta.url).href
        const checked = await programOf(fileURLToPath(path))
        builds(checked, [], cli, (exe, dir, cc) => {
            const ran = spawnSync(exe, [], { encoding: 'utf8', cwd: dir })
            assert.deepEqual([ran.status, ran.stdout, ran.stderr], onNode(path, [], dir), cc)
        })
    },
    // The home directory is `HOME`, an empty one too, with each backslash a slash, or else the system's, as Node has it.
    home: async () => {
        if (compilers.length === 0) { return }
        const checked = await programOf(fileURLToPath(new URL('./failures.f.js', import.meta.url).href))
        const { HOME: _, ...rest } = process.env
        builds(checked, [], cli, (exe, _, cc) => {
            for (const [env, home] of /** @type {const} */ ([[{ HOME: '/a\\b/' }, '/a/b/'], [{ HOME: '' }, ''], [{}, userInfo().homedir]])) {
                const ran = spawnSync(exe, ['homedir', ''], { encoding: 'utf8', env: { ...rest, ...env } })
                assert.deepEqual([ran.status, ran.stdout], [0, `homedir ok ${home}\n`], cc)
            }
        })
    },
    // `parallel` and `reach` answer in copies of the process what Node's runner does, and where a copy fails, is ended or cannot be made.
    copies: async () => {
        if (compilers.length === 0) { return }
        const path = new URL('./tasks.f.js', import.meta.url).href
        const checked = await programOf(fileURLToPath(path))
        // a `fork` of the program's own, which makes no copy past the first `FORKS`, and has an alarm end each copy after `ALARM` microseconds, and the program's own process `OWN` after its sixth: the last of those that `reach` works in, three for each command; and a `poll` that with `READABLE` says of a closed pipe that it can be read too, as macOS's does
        const forks = [
            '#define _GNU_SOURCE',
            '#include <dlfcn.h>',
            '#include <errno.h>',
            '#include <poll.h>',
            '#include <signal.h>',
            '#include <stdlib.h>',
            '#include <sys/time.h>',
            '#include <unistd.h>',
            'static void ends(const char *after) {',
            '    if (after == NULL) { return; }',
            '    if (atoi(after) == 0) { raise(SIGKILL); }',
            '    setitimer(ITIMER_REAL, &(struct itimerval){ { 0, 0 }, { 0, atoi(after) } }, NULL);',
            '}',
            'pid_t fork(void) {',
            '    static int made;',
            '    const char *forks = getenv("FORKS");',
            '    if (forks != NULL && made >= atoi(forks)) { errno = EAGAIN; return -1; }',
            '    made++;',
            '    pid_t pid = ((pid_t (*)(void))dlsym(RTLD_NEXT, "fork"))();',
            '    if (pid == 0) { ends(getenv("ALARM")); } else if (made == 6) { ends(getenv("OWN")); }',
            '    return pid;',
            '}',
            'int poll(struct pollfd *ends, nfds_t n, int wait) {',
            '    int r = ((int (*)(struct pollfd *, nfds_t, int))dlsym(RTLD_NEXT, "poll"))(ends, n, wait);',
            '    for (nfds_t k = 0; getenv("READABLE") != NULL && k < n; k++) { if ((ends[k].revents & POLLHUP) != 0) { ends[k].revents |= POLLIN; } }',
            '    return r;',
            '}',
            '',
        ].join('\n')
        const count = /** @type {const} */ ('120')
        builds(checked, [['forks.c', forks]], cli, (exe, dir, cc) => {
            const [made, out] = ['node.txt', 'out.txt'].map(x => join(dir, x))
            assert.deepEqual(onNode(path, [made, count], dir), [0, '', ''])
            const expected = readFileSync(made, 'utf8')
            /** @type {(env: Readonly<Record<string, string>>, ...args: readonly string[]) => readonly [number | null, string, string]} */
            const ran = (env, ...args) => {
                const { status, stdout, stderr } = spawnSync(exe, [out, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 })
                return [status, stdout, stderr]
            }
            const alarms = /** @type {const} */ (['0', '1', '300', '1000', '3000', '10000', '30000'])
            for (const env of [{ FJS_JOBS: '1' }, { FJS_JOBS: '2' }, { FJS_JOBS: '4' }, { FJS_JOBS: '7' }, {},
                { FJS_JOBS: '4', FORKS: '0' }, { FJS_JOBS: '4', FORKS: '1' }, ...alarms.flatMap(ALARM => [{ FJS_JOBS: '4', ALARM }, { FJS_JOBS: '4', ALARM, READABLE: '1' }])]) {
                rmSync(out, { force: true })
                assert.deepEqual(ran(env, count), [0, '', ''], `${cc} ${JSON.stringify(env)}`)
                // not `equal`, whose words for two texts as long as these take a while
                assert.ok(readFileSync(out, 'utf8') === expected, `${cc} ${JSON.stringify(env)}: another text`)
            }
            // copies whose process is gone end too, and with the last one the stream that they share, which `spawnSync` reads to its end
            for (const OWN of alarms) {
                const { status, signal, error } = spawnSync(exe, [out, count], { env: { ...process.env, FJS_JOBS: '4', OWN }, timeout: 20_000 })
                // a machine may be done before an alarm of more than a moment
                const done = Number(OWN) > 1 && status === 0
                assert.deepEqual([status, signal, error], done ? [0, null, undefined] : [null, OWN === '0' ? 'SIGKILL' : 'SIGALRM', undefined], `${cc} ${OWN}`)
            }
            // what a task throws is thrown, whichever process had the task
            for (const broken of ['0', '1', '50', '119']) {
                for (const FJS_JOBS of ['1', '4']) {
                    assert.deepEqual(ran({ FJS_JOBS }, count, broken), [1, '', `fjs: uncaught ${written(`the task ${broken}`)}\n`], `${cc} ${FJS_JOBS} ${broken}`)
                }
            }
        })
    },
    // A pipe has no size to refuse before the read, so `readFile` refuses the bytes past its bound, as Node's runner does.
    pipe: async () => {
        if (compilers.length === 0) { return }
        const checked = await programOf(fileURLToPath(new URL('./failures.f.js', import.meta.url).href))
        builds(checked, [], cli, (exe, dir, cc) => {
            assert.equal(spawnSync('mkfifo', [`${cc}.pipe`], { cwd: dir }).status, 0)
            for (const [size, out] of /** @type {const} */ ([[131_072, 'readFile ok\n'], [131_073, 'readFile undefined: the array is too big\n']])) {
                const ran = spawnSync('sh', ['-c', 'head -c "$1" /dev/zero > "$2" & exec "$0" readFile "$2"', exe, `${size}`, `${cc}.pipe`], { encoding: 'utf8', cwd: dir })
                assert.deepEqual([ran.status, ran.stdout], [0, out], cc)
            }
        })
    },
    // A program's exit code is an integer that `int` holds, and what is none ends the run.
    exitCode: () => {
        if (compilers.length === 0) { return }
        const one = program([
            '/** @type {(o: any) => any} */',
            "export const main = o => () => ['ok', o.args.length === 0 ? ['a value of the heap'] : o.args.length === 1 ? Number(o.args[0]) : o.args[0]]",
            '',
        ].join('\n'))
        builds(one, [], cli, (exe, _, cc) => {
            for (const [text, code] of /** @type {const} */ ([['0', 0], ['7', 7], ['255', 255]])) {
                assert.equal(spawnSync(exe, [text]).status, code, `${cc} ${text}`)
            }
            for (const args of [['1e20'], ['-1e20'], ['2147483648'], ['1.5'], ['NaN'], ['Infinity'], ['a string that is longer than a word', ''], []]) {
                const ran = spawnSync(exe, args, { encoding: 'utf8' })
                assert.deepEqual([ran.status, ran.stdout, ran.stderr], [1, '', 'fjs: trap: effects: a program that answers no exit code\n'], `${cc} ${args.join(' ')}`)
            }
        })
    },
    // POSIX ends a path at a null character, so each command refuses one rather than takes the path before it.
    nullCharacter: () => {
        if (compilers.length === 0) { return }
        const one = program([
            '/** @type {(o: any) => any} */',
            "export const main = o => ({ command: o.args[0], payload: o.args.slice(1).map(x => x.split('@').join('\\u0000')), continuation: r => () => r })",
            '',
        ].join('\n'))
        builds(one, [], cli, (exe, dir, cc) => {
            tree(dir)
            const cwd = join(dir, 'work')
            const commands = /** @type {const} */ (['readFile', 'readWhole', 'readdir', 'writeFile', 'writeUtf8File', 'writeBytes', 'mkdir', 'resolveFileModule', 'rename', 'access', 'stat', 'readBytes', 'createExclusive', 'writeExclusive']).map(x => [x, x === 'readdir' ? 'd@x' : 'in.txt@x'])
            for (const args of [...commands, ['write', 'stdout@x'], ['rename', 'in.txt', 'x@y'], ['resolveFileModule', './in.txt', 'file:///@x']]) {
                const ran = spawnSync(exe, args, { encoding: 'utf8', cwd })
                assert.deepEqual([ran.status, ran.stdout, ran.stderr], [1, '', 'fjs: trap: effects: a string with a null character, which the C host does not take\n'], `${cc} ${args.join(' ')}`)
            }
            assert.equal(readFileSync(join(cwd, 'in.txt'), 'utf8'), 'first line\nsecond\nthird\n', cc)
        })
    },
    overflow: () => {
        if (compilers.length === 0) { return }
        const deep = program([
            '/** @type {(n: number) => number} */',
            'const down = n => n === 0 ? 0 : 1 + down(n - 1)',
            '/** @type {(o: any) => any} */',
            'export const main = o => down(1e9)',
            '',
        ].join('\n'))
        builds(deep, [], cli, (exe, _, cc) => {
            const ran = spawnSync(exe, [], { encoding: 'utf8', env: { ...process.env, FJS_STACK_MIB: '16' } })
            assert.deepEqual([ran.status, ran.stderr], [134, 'fjs: stack overflow; FJS_STACK_MIB sets the stack\'s size\n'], cc)
        })
    },
    // Units at an address that tells no width are refused before the host reads or writes there, where the string has
    // none too, and so is a string to write whose address says units of one byte. A shift of 4 is that of the other
    // width, which a reader takes: the address is what tells.
    forged: () => {
        if (compilers.length === 0) { return }
        const [none, narrow] = /** @type {const} */ (['host: units at an address that tells no width', 'host: an admitted string whose units are not of two bytes'])
        const expected = [1, 2, 3, 4, 5, 6, 7].flatMap(at => [0, 1, 2, 3].map(k => `${at} ${k}: ${at !== 4 ? none : k < 2 ? 'taken' : narrow}\n`)).join('')
        for (const out of runs(program(echoing), forgedDriver, [])) { assert.equal(out, expected) }
    },
    // A program that keeps its constants starts with them as its file has them, and one whose constants throw keeps none.
    image: () => {
        if (compilers.length === 0 || process.platform !== 'linux') { return }
        const kept = program([
            '/** @type {(n: number) => string} */',
            "const text = n => n === 0 ? '' : 'constant ' + text(n - 1)",
            'const held = [text(3), { power: 3n ** 100n, f: x => x + text(1) }]',
            '/** @type {(o: any) => any} */',
            "export const main = o => ({ command: 'writeUtf8File', payload: ['out', [held[0], held[1].f(held[1].power), ...o.args].join()], continuation: r => () => ['ok', 0] })",
            '',
        ].join('\n'))
        const expected = `constant constant constant ,${3n ** 100n}constant ,x`
        builds(kept, [], cli, (exe, dir, cc) => {
            const image = join(dir, `${cc}.image`)
            /** @type {(file: string) => readonly [number | null, string, string]} */
            const ran = file => {
                const out = join(dir, 'out')
                rmSync(out, { force: true })
                const { status, stderr } = spawnSync(file, ['x'], { encoding: 'utf8', cwd: dir })
                return [status, existsSync(out) ? readFileSync(out, 'utf8') : '', stderr]
            }
            assert.deepEqual(ran(exe), [0, expected, ''], cc)
            /** @type {(from: string, to: string) => number | null} */
            const keep = (from, to) => spawnSync(from, [], { env: { ...process.env, FJS_IMAGE: to } }).status
            assert.equal(keep(exe, image), 0, cc)
            assert.deepEqual(ran(image), [0, expected, ''], cc)
            // the constants are the file's: other bytes there are another constant
            const bytes = readFileSync(image)
            const units = Buffer.from('constant constant constant ', 'utf16le')
            const at = bytes.lastIndexOf(units)
            assert.ok(at > readFileSync(exe).length, cc)
            Buffer.from('CONSTANT', 'utf16le').copy(bytes, at)
            writeFileSync(`${image}.other`, bytes, { mode: 0o755 })
            assert.deepEqual(ran(`${image}.other`), [0, expected.replace('constant', 'CONSTANT'), ''], cc)
            // a file cut short has no image, and makes its constants
            writeFileSync(`${image}.cut`, readFileSync(image).subarray(0, -1), { mode: 0o755 })
            assert.deepEqual(ran(`${image}.cut`), [0, expected, ''], cc)
            assert.equal(keep(exe, join(dir, 'none', 'x')), 1, cc)
        })
        const throws = program(`${throwing}export const main = o => () => ['ok', 0]\n`)
        builds(throws, [], cli, (exe, dir, cc) => {
            const { status } = spawnSync(exe, [], { env: { ...process.env, FJS_IMAGE: join(dir, 'image') } })
            assert.deepEqual([status, existsSync(join(dir, 'image'))], [1, false], cc)
        })
    },
    // What a module constant throws while `fjs_init` runs is the value, as Node's import throws it, not a bare trap.
    initThrow: () => {
        if (compilers.length === 0) { return }
        // L1's text of the error, which its table takes from NaNVM's error.rs, not V8's
        const thrown = /** @type {const} */ ('TypeError: Cannot convert undefined or null to object')
        for (const out of runs(program(throwing), initDriver)) { assert.equal(out, `throw ${written(thrown)}\n`) }
    },
    // An export that is a value is a function of no parameters that answers it, and one with a rest parameter is one that `any.host_call` calls.
    values: () => {
        if (compilers.length === 0) { return }
        for (const out of runs(program(valued), valuedDriver)) { assert.equal(out, `${written('abab')}\n${written(3)}\n`) }
    },
    // The recover after a throw keeps a value of the heap that the call threw, and the program runs on. The host
    // writes the value, a string whose units it reads two bytes each, or one byte each of a narrow one.
    callThrow: () => {
        if (compilers.length === 0) { return }
        const once = `${written('abcdefghijklmn')}\n${written('klmnopqrstuvwxyz')}\n`
        for (const strings of /** @type {const} */ (['stock', 'narrow'])) {
            for (const out of runs(program(throwingCall, strings), callDriver)) { assert.equal(out, `${once}${once}`, strings) }
        }
    },
}
