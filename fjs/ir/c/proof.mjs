/**
 * Host proofs of the C emitter: what only a C compiler can settle
 * ([c-backend.md, choice C8](../../../doc/sasha-gil/ir/c-backend.md#open-choices)).
 *
 * [`proof.f.js`](./proof.f.js) holds the C text that the emitter writes.
 * Whether a C compiler takes it, and whether the code computes what the
 * IR means, needs the compiler, and FunctionalScript runs none. So each
 * module of [`testlib.f.js`](./testlib.f.js) is written as C here, with a
 * driver that calls every function it exports on inputs at the edges of
 * its parameters' types, and built by each of clang and gcc that the host
 * has, at `-O2`. The answers are compared with those of the module that
 * the [WASM emitter](../wasm/module.f.js) writes, run by the host's engine,
 * which [`../wasm/proof.mjs`](../wasm/proof.mjs) proves against JavaScript
 * twins. A trap is an answer too: the driver is the host, whose catch
 * point, `fjs_catch`, takes each trap, and writes `trap`. A host with neither compiler runs nothing here, and
 * neither does Windows, whose C runtime has no `sigsetjmp`.
 *
 * @import { Module, Type } from '../types.ts'
 */

import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { assertOk } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { bitsOf } from '../../types/number/module.f.js'
import { check } from '../check/module.f.js'
import { fits, interfacesOf, u } from '../module.f.js'
import { emit as emitWasm } from '../wasm/module.f.js'
import { emit } from './module.f.js'
import { modules } from './testlib.f.js'

/** The compilers of the host that the proofs build with: clang and gcc, where each answers `--version`. */
const compilers = process.platform === 'win32' ? [] : ['clang', 'gcc'].filter(cc => spawnSync(cc, ['--version']).status === 0)

/** Floats of every kind, among them the bounds that `trunc_sat` saturates to and past. */
const floats = [0, -0, 1, -1, 0.5, -2.5, 3, 7.25, 1e10, -1e10, 2 ** 31, 2 ** 32, 2 ** 53, -(2 ** 63), 2 ** 64, 1e300, -1e300, Infinity, -Infinity, NaN, 5e-324, 0.1, 4_294_967_295.5, -0.75, 300.9, -5.5]

/** Floats for a function that loops or calls itself as often as one says: no NaN, on which `pow` never stops. */
const counts = [0, -0, 1, -1, 0.5, -2.5, 3, 7.25, 12, 0.1]

/** The functions that loop or call themselves as often as a float says, which take `counts`. */
const bounded = ['pow', 'factorial', 'triangle', 'fib', 'steps']

/** A function that never answers, which no case calls. */
const endless = ['spin', 'guarded']

/** Whether a scalar is a float. @type {(t: Type) => boolean} */
const isFloat = t => t[0] === 'f64' || t[0] === 'f64c'

/** The inputs of a scalar parameter: the ends of a range and the marks between them, `0` and `1` of a `bool`, or floats. @type {(t: Type, small: boolean) => readonly (bigint | number)[]} */
const inputs = (t, small) => {
    if (t[0] === 'int') {
        const [, lo, hi] = t
        const marks = [lo, lo + 1n, -1n, 0n, 1n, 31n, 32n, 0x7fff_ffffn, 0x8000_0000n, 0xffff_ffffn, (1n << 63n) - 1n, hi - 1n, hi, (lo + hi) / 2n]
        return [...new Set(marks)].filter(v => lo <= v && v <= hi)
    }
    return t[0] === 'sum' ? [0n, 1n] : small ? counts : floats
}

/** The cases of a function, each a list of its arguments: every input of each parameter, the others at one of theirs in turn. @type {(pools: readonly (readonly (bigint | number)[])[]) => readonly (readonly (bigint | number)[])[]} */
const casesOf = pools => pools.length === 0
    ? [[]]
    : pools.flatMap((p, j) => p.map((v, k) => pools.map((q, i) => i === j ? v : q[(k + i) % q.length])))

/** An answer as text: an integer in its range's reading, a float's bits, or `nan`, the one NaN FunctionalScript has. @type {(t: Type, v: unknown) => string} */
const shown = (t, v) => {
    if (isFloat(t)) { return Number.isNaN(v) ? 'nan' : bitsOf(Number(v)).toString(16) }
    const signed = t[0] === 'int' && t[1] < 0n
    const bits = t[0] === 'int' && !fits(32)(t) ? 64 : 32
    const x = BigInt(/** @type {bigint | number} */ (v))
    return String(signed ? BigInt.asIntN(bits, x) : BigInt.asUintN(bits, x))
}

/** The C type of a scalar, as the emitter writes it. @type {(t: Type) => string} */
const ctype = t => isFloat(t) ? 'double' : t[0] !== 'int' ? 'uint32_t' : `${t[1] < 0n ? '' : 'u'}int${fits(32)(t) ? 32 : 64}_t`

/** An argument as C: a float by its bits, an integer through a 64-bit literal. @type {(t: Type, v: bigint | number) => string} */
const argument = (t, v) => isFloat(t)
    ? `fjsh_from_bits(UINT64_C(0x${bitsOf(Number(v)).toString(16)}))`
    : `(${ctype(t)})${BigInt(v) < 0n ? `(-${-BigInt(v) - 1n}LL - 1)` : `${v}ULL`}`

/** What prints an answer of `t`, as `shown` writes it. @type {(t: Type, x: string) => string} */
const printed = (t, x) => isFloat(t) ? `shown(${x});` : ctype(t).startsWith('u') ? `printf("%llu", (unsigned long long)${x});` : `printf("%lld", (long long)${x});`

/**
 * The C text of a module and a driver that runs `fjs_start` first, where
 * the module has a memory, and `fjs_init`, where it has constants, then case `k` as the `k`th `case`, each answer
 * on a line of its own: a trap's `abort`, or the fault of an address past
 * the memory, jumps back to the loop, which writes `trap`.
 *
 * @type {(text: string, start: boolean, init: boolean, cases: readonly (readonly [string, readonly Type[], readonly Type[], readonly (bigint | number)[]])[]) => string}
 */
const driver = (text, start, init, cases) => [
    text,
    'static sigjmp_buf trapped;',
    'static void shown(double x) { if (x != x) { printf("nan"); } else { printf("%llx", (unsigned long long)fjsh_to_bits(x)); } }',
    'static void one(int k) {',
    '    switch (k) {',
    ...cases.map(([name, params, results, args], k) => {
        const call = `fjs_${name}(${args.map((v, j) => argument(params[j], v)).join(', ')})`
        return `    case ${k}: ${results.length === 0 ? `${call};` : printed(results[0], call)} break;`
    }),
    '    }',
    '}',
    'int main(void) {',
    '    fjs_catch = &trapped;',
    ...(start ? ['    fjs_start();'] : []),
    ...(init ? ['    if (sigsetjmp(trapped, 1) != 0) { printf("init trap\\n"); return 0; }', '    fjs_init();'] : []),
    `    for (volatile int k = 0; k < ${cases.length}; k++) {`,
    '        if (sigsetjmp(trapped, 1) == 0) { one(k); printf("\\n"); } else { printf("trap\\n"); }',
    '        fflush(stdout);',
    '    }',
    '    return 0;',
    '}',
    '',
].join('\n')

/** The scalars of a parameter or a result: none of `unit` and `never`, else the one it is. @type {(t: Type) => readonly Type[]} */
const scalarsOf = t => (t[0] === 'product' && t[1].length === 0) || (t[0] === 'sum' && t[1].length === 0) ? [] : [t]

/** A scalar as the word that carries it: a sealed value's carrier, as an unsigned range, and any other scalar itself. @type {(m: Module, t: Type) => Type} */
const wordOf = (m, t) => {
    if (t[0] !== 'sealed') { return t }
    const [, module, name] = t
    const types = interfacesOf(m).find(([k]) => k === module)?.[1].types ?? []
    return types.find(([k]) => k === name)?.[1].carrier === 'i64' ? u(64) : u(32)
}

/** The answers of the cases by the WASM emitter's module, in the host's engine. @type {(m: Module, cases: readonly (readonly [string, readonly Type[], readonly Type[], readonly (bigint | number)[]])[]) => readonly string[]} */
const wasmAnswers = (m, cases) => {
    const compiled = new WebAssembly.Module(new Uint8Array(write(emitWasm(assertOk(check(m)), false))))
    // A module that imports the memory gets one of a page, as the WASM emitter's proofs give it, and so does its C, and
    // `data_base` is where the C emitter puts the data segment. A module whose proofs run here imports nothing else.
    const memory = new WebAssembly.Memory({ initial: 1 })
    const dataBase = new WebAssembly.Global({ value: 'i32', mutable: false }, 0x100)
    /** @type {Record<string, Record<string, WebAssembly.Memory | WebAssembly.Global>>} */
    const imports = {}
    for (const x of WebAssembly.Module.imports(compiled)) {
        assert.ok(x.kind === 'memory' || x.name === 'data_base', `${x.module}.${x.name}`)
        imports[x.module] = { ...imports[x.module], [x.name]: x.kind === 'memory' ? memory : dataBase }
    }
    const instance = new WebAssembly.Instance(compiled, imports)
    const init = /** @type {(() => void) | undefined} */ (instance.exports.init)
    if (init !== undefined) { init() }
    return cases.map(([name, params, results, args]) => {
        const f = /** @type {(...a: readonly unknown[]) => unknown} */ (instance.exports[name])
        const a = args.map((v, j) => isFloat(params[j]) ? v : params[j][0] === 'int' && !fits(32)(params[j]) ? BigInt.asIntN(64, BigInt(v)) : Number(BigInt.asIntN(32, BigInt(v))))
        /** @type {{ readonly answer: unknown } | null} */
        let r = null
        try { r = { answer: f(...a) } } catch { return 'trap' }
        return results.length === 0 ? '' : shown(results[0], r.answer)
    })
}

/** The proof of a module: its C, built by each compiler, answers each case as its WASM does. @type {(m: Module) => () => void} */
const runs = m => () => {
    const checked = assertOk(check(m))
    const exported = new Set(m.exports)
    const cases = checked.functions.flatMap(([name, f]) => {
        if (!exported.has(name) || endless.includes(name)) { return [] }
        const params = f.params.flatMap(([, t]) => scalarsOf(t)).map(t => wordOf(m, t))
        const results = scalarsOf(f.result).map(t => wordOf(m, t))
        return casesOf(params.map(t => inputs(t, bounded.includes(name)))).map(args => /** @type {const} */ ([name, params, results, args]))
    })
    const expected = wasmAnswers(m, cases)
    const release = assertOk(emit(checked))
    // A debug build differs only where the module has a memory, whose addresses it checks.
    const builds = release.includes('fjsm_memory') ? [['release', release], ['debug', assertOk(emit(checked, true))]] : [['release', release]]
    for (const [build, text] of builds) {
        for (const [cc, out] of ranBy(driver(text, text.includes('\nvoid fjs_start(void) {'), checked.constants.length > 0, cases))) {
            const answers = out.split('\n').slice(0, -1)
            cases.forEach(([name, , , args], k) => assert.equal(answers[k], expected[k], `${cc}, ${build}: ${name}(${args.join(', ')})`))
        }
    }
}

/** What a C program writes, built by each compiler, which it ends with status 0. @type {(source: string) => readonly (readonly [string, string])[]} */
const ranBy = source => {
    const dir = mkdtempSync(join(tmpdir(), 'fjs-c-'))
    try {
        const file = join(dir, 'm.c')
        writeFileSync(file, source)
        return compilers.map(cc => {
            const exe = join(dir, cc)
            const built = spawnSync(cc, ['-std=gnu11', '-O2', '-ffp-contract=off', '-w', file, '-o', exe, '-lm'], { encoding: 'utf8' })
            assert.equal(built.status, 0, built.stderr)
            const ran = spawnSync(exe, [], { encoding: 'utf8' })
            assert.equal(ran.status, 0, ran.stderr)
            return /** @type {const} */ ([cc, ran.stdout])
        })
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

/**
 * The handler of faults that `fjs_start` installs takes a fault in the
 * memory's addresses as a trap, and hands any other to the handler that
 * the host installed before: here one that writes `theirs` and ends.
 */
const faults = () => {
    const text = assertOk(emit(assertOk(check(modules.outside))))
    const source = [
        text,
        '#include <unistd.h>',
        'static sigjmp_buf trapped;',
        'static void theirs(int s) { (void)s; printf("theirs\\n"); fflush(stdout); _exit(0); }',
        'int main(void) {',
        '    signal(SIGSEGV, theirs);',
        '    signal(SIGBUS, theirs);',
        '    fjs_start();',
        '    fjs_catch = &trapped;',
        '    if (sigsetjmp(trapped, 1) == 0) { printf("%u\\n", fjs_read32(UINT32_C(0xfffffffe))); } else { printf("%s\\n", fjs_trap_reason); }',
        '    *(volatile int *)0 = 1;',
        '    printf("no fault\\n");',
        '    return 0;',
        '}',
        '',
    ].join('\n')
    for (const [cc, out] of ranBy(source)) { assert.equal(out, 'memory: out of bounds\ntheirs\n', cc) }
}

/** A debug build traps on a load past the memory whose value nothing uses, which a C compiler may drop in a release build. */
const unusedLoad = () => {
    const text = assertOk(emit(assertOk(check(modules.outside)), true))
    const source = [
        text,
        'static sigjmp_buf trapped;',
        'int main(void) {',
        '    fjs_start();',
        '    fjs_catch = &trapped;',
        '    if (sigsetjmp(trapped, 1) == 0) { fjs_read32(UINT32_C(0x10000)); printf("no trap\\n"); } else { printf("%s\\n", fjs_trap_reason); }',
        '    return 0;',
        '}',
        '',
    ].join('\n')
    for (const [cc, out] of ranBy(source)) { assert.equal(out, 'memory: out of bounds\n', cc) }
}

export const proof = { ...Object.fromEntries(Object.entries(modules).map(([name, m]) => [name, runs(m)])), faults, unusedLoad }
