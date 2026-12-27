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
import { call, f64, fits, fn, interfacesOf, let_, mayFail, misuse, own, sealed, signature, trap, u } from '../module.f.js'
import { guarded, trapSites } from '../testlib.f.js'
import { emit as emitWasm } from '../wasm/module.f.js'
import { reasonsOf } from '../wasm/traps.mjs'
import { warnings } from './compilers.mjs'
import { emit, emitUnits } from './module.f.js'
import { modules } from './testlib.f.js'
import { cChecked, ownedReadyOf, readyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/** What the C emitter reads of a module that has its own `dup` and `drop`. */
const ownedC = ownedReadyOf(cChecked)

/** What the C emitter reads of a module. */
const readyC = readyOf(cChecked)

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
 * The C text of a module and a driver that runs `fjs_start` first, which
 * every module has, and `fjs_init`, where it has constants, then case `k` as the `k`th `case`, each answer
 * on a line of its own: a trap, or the fault of an address past the
 * memory, jumps back to the loop, which writes `trap`, and the trap's text
 * after it where `reasons` asks for it.
 *
 * @type {(text: string, init: boolean, cases: readonly (readonly [string, readonly Type[], readonly Type[], readonly (bigint | number)[]])[], reasons: boolean) => string}
 */
const driver = (text, init, cases, reasons) => [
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
    '    fjs_start();',
    ...(init ? ['    if (sigsetjmp(trapped, 1) != 0) { printf("init trap\\n"); return 0; }', '    fjs_init();'] : []),
    `    for (volatile int k = 0; k < ${cases.length}; k++) {`,
    `        if (sigsetjmp(trapped, 1) == 0) { one(k); printf("\\n"); } else { ${reasons ? 'printf("trap: %s\\n", fjs_trap_reason);' : 'printf("trap\\n");'} }`,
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

/**
 * The answers of the cases by the WASM emitter's module, in the host's
 * engine, after `init` where `init` asks for it: a debug build's, whose
 * traps give their text, where `reasons` asks for it.
 *
 * @type {(m: Module, cases: readonly (readonly [string, readonly Type[], readonly Type[], readonly (bigint | number)[]])[], reasons: boolean, init: boolean) => readonly string[]}
 */
const wasmAnswers = (m, cases, reasons, init) => {
    const compiled = new WebAssembly.Module(new Uint8Array(write(emitWasm(assertOk(ownedWasm(m)), false, reasons))))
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
    const started = /** @type {(() => void) | undefined} */ (instance.exports.init)
    if (init && started !== undefined) { started() }
    const reasonOf = reasonsOf(compiled, instance.exports)
    return cases.map(([name, params, results, args]) => {
        const f = /** @type {(...a: readonly unknown[]) => unknown} */ (instance.exports[name])
        const a = args.map((v, j) => isFloat(params[j]) ? v : params[j][0] === 'int' && !fits(32)(params[j]) ? BigInt.asIntN(64, BigInt(v)) : Number(BigInt.asIntN(32, BigInt(v))))
        /** @type {{ readonly answer: unknown } | null} */
        let r = null
        try { r = { answer: f(...a) } } catch (e) { return reasons ? `trap: ${/** @type {Error} */ (reasonOf(e)).message}` : 'trap' }
        return results.length === 0 ? '' : shown(results[0], r.answer)
    })
}

/**
 * The proof of a module: its C, built by each compiler, answers each case
 * as its WASM does, after `init` unless `init` is `false`, and each trap
 * with the text of its site where `reasons` asks for it.
 *
 * @type {(m: Module, reasons?: boolean, init?: boolean) => () => void}
 */
const runs = (m, reasons = false, init = true) => () => {
    const ready = assertOk(ownedC(m))
    const { module: checked } = ready
    const exported = new Set(m.exports)
    const cases = checked.functions.flatMap(([name, f]) => {
        if (!exported.has(name) || endless.includes(name)) { return [] }
        const params = f.params.flatMap(([, t]) => scalarsOf(t)).map(t => wordOf(m, t))
        const results = scalarsOf(f.result).map(t => wordOf(m, t))
        return casesOf(params.map(t => inputs(t, bounded.includes(name)))).map(args => /** @type {const} */ ([name, params, results, args]))
    })
    const expected = wasmAnswers(m, cases, reasons, init)
    const release = assertOk(emit(ready))
    // A debug build differs only where the module has a memory, whose addresses it checks.
    const builds = release.includes('fjsm_memory') ? [['release', release], ['debug', assertOk(emit(ready, true))]] : [['release', release]]
    // A build of several translation units, whose driver includes the header that they share.
    const { files } = assertOk(emitUnits(ready, false, 3))
    const all = /** @type {const} */ ([...builds.map(([build, text]) => /** @type {const} */ ([build, text, []])), /** @type {const} */ (['units', '#include "program.internal.h"\n', files])])
    for (const [build, text, others] of all) {
        for (const [cc, out] of ranBy(driver(text, init && checked.constants.length > 0, cases, reasons), others)) {
            const answers = out.split('\n').slice(0, -1)
            cases.forEach(([name, , , args], k) => assert.equal(answers[k], expected[k], `${cc}, ${build}: ${name}(${args.join(', ')})`))
        }
    }
}

/** What a C program writes, built by each compiler from `source` and the files `others`, which it ends with status 0. @type {(source: string, others?: readonly (readonly [string, string])[]) => readonly (readonly [string, string])[]} */
const ranBy = (source, others = []) => {
    const dir = mkdtempSync(join(tmpdir(), 'fjs-c-'))
    try {
        const file = join(dir, 'm.c')
        writeFileSync(file, source)
        for (const [name, text] of others) { writeFileSync(join(dir, name), text) }
        const units = others.flatMap(([name]) => name.endsWith('.c') ? [join(dir, name)] : [])
        return compilers.map(cc => {
            const exe = join(dir, cc)
            const built = spawnSync(cc, ['-std=gnu11', '-O2', '-ffp-contract=off', ...warnings(cc), file, ...units, '-o', exe, '-lm'], { encoding: 'utf8' })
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
    const text = assertOk(emit(assertOk(ownedC(modules.outside))))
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

/**
 * A `SIGSEGV` that a program sends itself has no access that runs again,
 * so what was there before `fjs_start` takes it at once: the default
 * action ends the process, and an ignored signal stays ignored, with the
 * memory's handler still there. A fault of the hardware ends the process
 * in both cases. macOS on arm64 gives a sent `SIGSEGV` the `si_code` of a
 * fault, so the handler takes it as one, and there an ignored one that is
 * sent ends the process too.
 */
const sent = () => {
    const text = assertOk(emit(assertOk(ownedC(modules.outside))))
    const source = [
        text,
        '#include <sys/wait.h>',
        '#include <unistd.h>',
        'static sigjmp_buf trapped;',
        'static void child(void (*before)(int), int flags, int raised) {',
        '    // A fault that runs again without end fails the proof, and does not hang it.',
        '    alarm(20);',
        '    struct sigaction host;',
        '    memset(&host, 0, sizeof host);',
        '    host.sa_handler = before;',
        '    host.sa_flags = flags;',
        '    sigemptyset(&host.sa_mask);',
        '    sigaction(SIGSEGV, &host, 0);',
        '    sigaction(SIGBUS, &host, 0);',
        '    fjs_start();',
        '    if (raised) { raise(SIGSEGV); } else { *(volatile int *)0 = 1; }',
        '    if (before == SIG_DFL || !raised) { _exit(1); }',
        '    fjs_catch = &trapped;',
        '    if (sigsetjmp(trapped, 1) == 0) { printf("%u\\n", fjs_read32(UINT32_C(0xfffffffe))); _exit(1); }',
        '    _exit(7);',
        '}',
        'static void run(void (*before)(int), int flags, int raised) {',
        '    pid_t p = fork();',
        '    if (p == 0) { child(before, flags, raised); }',
        '    int status = 0;',
        '    waitpid(p, &status, 0);',
        '    if (WIFSIGNALED(status)) { int s = WTERMSIG(status); printf(s == SIGSEGV || s == SIGBUS ? "ended by the fault\\n" : "ended by another signal\\n"); } else { printf("%d\\n", WEXITSTATUS(status)); }',
        '    fflush(stdout);',
        '}',
        'int main(void) {',
        '    int flags[2] = { 0, SA_SIGINFO };',
        '    for (int k = 0; k < 2; k++) {',
        '        run(SIG_DFL, flags[k], 1);',
        '        run(SIG_DFL, flags[k], 0);',
        '        run(SIG_IGN, flags[k], 1);',
        '        run(SIG_IGN, flags[k], 0);',
        '    }',
        '    return 0;',
        '}',
        '',
    ].join('\n')
    const ended = 'ended by the fault\n'
    const ignored = process.platform === 'darwin' && process.arch === 'arm64' ? ended : '7\n'
    for (const [cc, out] of ranBy(source)) { assert.equal(out, `${ended}${ended}${ignored}${ended}`.repeat(2), cc) }
}

/** A debug build traps on a load past the memory whose value nothing uses, which a C compiler may drop in a release build. */
const unusedLoad = () => {
    const text = assertOk(emit(assertOk(ownedC(modules.outside)), true))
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

const resource = sealed('External', 'handle')
const open = call('External', 'open', [])

/**
 * The client of [`../wasm/recovery.proof.mjs`](../wasm/recovery.proof.mjs):
 * it opens a handle of the host and sends it, calls back into itself
 * through the host, or traps.
 *
 * @type {Module}
 */
const client = {
    imports: [['External', {
        abi: 'test:external',
        types: [['handle', { variants: ['handle'], carrier: 'i64' }]],
        functions: [
            ['open', signature([], resource)],
            ['send', mayFail(signature([own('h', resource)], f64))],
            ['callback', mayFail(signature([['h', resource]], f64))],
        ],
    }]],
    functions: [
        ['transfer', fn([], f64, () => call('External', 'send', [open]))],
        ['parent', fn([], f64, () => let_('h', open, h =>
            let_('child', call('External', 'callback', [h]), () => call('External', 'send', [h]))))],
        ['trap', fn([], f64, () => let_('h', open, () => trap('after open')))],
        ['misuse', fn([], f64, () => let_('h', open, () => misuse('after open')))],
    ],
    exports: ['transfer', 'parent', 'trap', 'misuse'],
}

/**
 * The steps of the recovery proof, each an entry of the host into the
 * client: the export that it calls, whether the host's `send` fails, and
 * the export that `callback` enters, again, from inside the first.
 *
 * @type {readonly (readonly [string, boolean, string])[]}
 */
const steps = [
    ['transfer', false, 'transfer'],
    ['transfer', true, 'transfer'],
    ['parent', false, 'transfer'],
    ['parent', false, 'trap'],
    ['parent', true, 'transfer'],
    ['trap', false, 'transfer'],
    ['misuse', false, 'transfer'],
    ['transfer', false, 'transfer'],
]

/**
 * What the host writes of the steps, by the WASM emitter's debug build, as
 * a host of JavaScript runs it: each entry's answer or the text of its
 * failure, and, inside a `parent`, the child's first.
 *
 * @type {() => string}
 */
const recoveredByWasm = () => {
    const compiled = new WebAssembly.Module(new Uint8Array(write(emitWasm(assertOk(readyWasm(client)), false, true))))
    /** @type {string[]} */
    const out = []
    let failing = false
    let child = 'transfer'
    let handles = 0
    /** @type {(e: unknown) => unknown} */
    let reasonOf = e => e
    /** @type {WebAssembly.Exports} */
    let exports = {}
    /** @type {(name: string) => number} */
    const enter = name => /** @type {() => number} */ (exports[name])()
    /** @type {(e: unknown) => string} */
    const textOf = e => /** @type {Error} */ (reasonOf(e)).message
    const instance = new WebAssembly.Instance(compiled, { 'test:external': {
        open: () => BigInt(++handles),
        send: /** @param {bigint} h */ h => { if (failing) { throw new Error('provider failure') } return Number(h) },
        callback: () => {
            try {
                const r = enter(child)
                out.push(`child ${r}`)
                return r
            } catch (e) {
                out.push(`child trap: ${textOf(e)}`)
                throw new Error('child failed')
            }
        },
    } })
    exports = instance.exports
    reasonOf = reasonsOf(compiled, exports)
    for (const [name, fails, inner] of steps) {
        failing = fails
        child = inner
        try { out.push(`${name} ${enter(name)}`) } catch (e) { out.push(`${name} trap: ${textOf(e)}`) }
    }
    return `${out.join('\n')}\n`
}

/**
 * The same steps by the C emitter's build, whose host is C: each entry
 * sets its own catch point, `callback`'s inside the outer one's, and a
 * failure of the host is `fjs_fail`.
 */
const recovery = () => {
    const text = assertOk(emit(assertOk(readyC(client))))
    const source = [
        text,
        'static int failing = 0;',
        'static double (*child)(void) = fjs_transfer;',
        'static uint64_t handles = 0;',
        'uint64_t fjsi_16_test_3a_external_open(void) { return ++handles; }',
        'double fjsi_16_test_3a_external_send(uint64_t h) { if (failing) { fjs_fail("provider failure"); } return (double)h; }',
        'double fjsi_16_test_3a_external_callback(uint64_t h) {',
        '    (void)h;',
        '    sigjmp_buf inner;',
        '    sigjmp_buf *before = fjs_catch;',
        '    fjs_catch = &inner;',
        '    if (sigsetjmp(inner, 1) == 0) { double r = child(); fjs_catch = before; printf("child %g\\n", r); return r; }',
        '    fjs_catch = before;',
        '    printf("child trap: %s\\n", fjs_trap_reason);',
        '    fjs_fail("child failed");',
        '}',
        'static void step(const char *name, double (*f)(void), int fails, double (*inner)(void)) {',
        '    failing = fails;',
        '    child = inner;',
        '    sigjmp_buf top;',
        '    sigjmp_buf *before = fjs_catch;',
        '    fjs_catch = &top;',
        '    if (sigsetjmp(top, 1) == 0) { double r = f(); printf("%s %g\\n", name, r); } else { printf("%s trap: %s\\n", name, fjs_trap_reason); }',
        '    fjs_catch = before;',
        '}',
        'int main(void) {',
        ...steps.map(([name, fails, inner]) => `    step("${name}", fjs_${name}, ${fails ? 1 : 0}, fjs_${inner});`),
        '    return 0;',
        '}',
        '',
    ].join('\n')
    const expected = recoveredByWasm()
    for (const [cc, out] of ranBy(source)) { assert.equal(out, expected, cc) }
}

export const proof = {
    ...Object.fromEntries(Object.entries(modules).map(([name, m]) => [name, runs(m)])),
    faults,
    sent,
    unusedLoad,
    // Each trap's text is its site's, as a debug build of WASM gives it, and so is the text of a guarded constant read before `init`.
    reasons: runs(trapSites, true),
    beforeInit: runs(guarded, true, false),
    recovery,
}
