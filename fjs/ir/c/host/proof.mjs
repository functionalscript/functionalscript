/**
 * Host proof of the [C host](./host.c): a program of FunctionalScript,
 * lowered over the runtime, written as C with its `program.h`, and built
 * with the host and a driver by each of clang and gcc that the machine has,
 * at `-O2`. The driver admits each case's arguments, calls the program and
 * writes its answer by `fjs_write`, which must be what [`written`](./text/module.f.js)
 * writes of the answer of the same functions as JavaScript runs them; and a
 * module whose constant throws while `fjs_init` runs, where the host reads
 * the value thrown, as the JavaScript loader does (#4924). A
 * machine with neither compiler, or Windows, runs nothing here.
 *
 * @module
 */

import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { assertOk } from '../../../asserts/module.f.js'
import { check } from '../../check/module.f.js'
import { lower } from '../../from_fast/module.f.js'
import { errorTable } from '../../from_fast/link/module.f.js'
import { readL1 } from '../../from_fast/bundle/module.mjs'
import { l1Runtime, l1Whole, sourceOf } from '../../from_fast/testlib.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { emit, header } from '../module.f.js'
import { pack } from '../../runtime/string/short.f.js'
import { admitted, written } from './text/module.f.js'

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

/** The module of the text `text`, lowered over the runtime as the benchmark's programs are. @type {(text: string) => import('../../types.ts').Checked} */
const program = text => {
    const l1 = assertOk(readL1())
    const errorsText = readFileSync(new URL('../../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8')
    const errors = assertOk(errorTable(assertOk(sourceOf(errorsText)).fast))
    const runtime = { ...l1Runtime(errors), l1: assertOk(lower(l1Whole, l1Runtime(errors))(l1.fast, l1.imports)), paged: true }
    const { fast, imports } = assertOk(sourceOf(text))
    return assertOk(check(assertOk(lifetime(assertOk(lower({}, runtime)(fast, imports))))))
}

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

/** Builds `checked` with the host and `main` by each compiler, and answers what each run writes. @type {(checked: import('../../types.ts').Checked, main: string) => readonly string[]} */
const runs = (checked, main) => {
    const host = new URL('./', import.meta.url).pathname
    const dir = mkdtempSync(join(tmpdir(), 'fjs-c-host-'))
    try {
        writeFileSync(join(dir, 'program.c'), assertOk(emit(checked)))
        writeFileSync(join(dir, 'program.h'), assertOk(header(checked)))
        writeFileSync(join(dir, 'main.c'), main)
        return compilers.map(cc => {
            const exe = join(dir, cc)
            const built = spawnSync(cc, ['-std=gnu11', '-O2', '-ffp-contract=off', '-w', `-I${dir}`, `-I${host}`, join(dir, 'program.c'), join(host, 'host.c'), join(dir, 'main.c'), '-o', exe, '-lm'], { encoding: 'utf8' })
            assert.equal(built.status, 0, built.stderr)
            const ran = spawnSync(exe, [], { encoding: 'utf8' })
            assert.equal(ran.status, 0, ran.stderr)
            return ran.stdout
        })
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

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
    // What a module constant throws while `fjs_init` runs is the value, as Node's import throws it, not a bare trap.
    initThrow: () => {
        if (compilers.length === 0) { return }
        // L1's text of the error, which its table takes from NaNVM's error.rs, not V8's
        const thrown = /** @type {const} */ ('TypeError: Cannot convert undefined or null to object')
        for (const out of runs(program(throwing), initDriver)) { assert.equal(out, `throw ${written(thrown)}\n`) }
    },
    // The recover after a throw keeps a value of the heap that the call threw, and the program runs on.
    callThrow: () => {
        if (compilers.length === 0) { return }
        const once = `${written('abcdefghijklmn')}\n${written('klmnopqrstuvwxyz')}\n`
        for (const out of runs(program(throwingCall), callDriver)) { assert.equal(out, `${once}${once}`) }
    },
}
