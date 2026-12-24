// @ts-nocheck
// The benchmark of benchmark.md as C (c-backend.md, slice c4, milestone M1):
// lowers fjs/ir/benchmark/programs.f.js as benchmark.run.mjs does, writes it
// as C with fjs/ir/c and its program.h, builds it with the C host of
// fjs/ir/c/host and a driver, by each of clang and gcc that the machine has,
// at -O2 and -O3, and checks that each program answers the bits that
// JavaScript's answer is, as the WASM build's are on V8. Then it times each
// program as C beside the WASM build on V8 and the program as JavaScript.
// `callMany` takes a function of the host, which the C host gives none of
// yet (choice C10 A): it is left out. Where `wasm2c` (wabt) is on the PATH,
// it also builds the same WASM, as wasm2c turns it into C, with the same C
// host and driver, as a column of each compiler: how our C compares with a
// translation that keeps WASM's shape. It is a prototype, not part of the
// build.
//
// From the repository's root:
//
//   node doc/sasha-gil/ir/benchmark.c.run.mjs

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { assertOk } from '../../../fjs/asserts/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { check } from '../../../fjs/ir/check/module.f.js'
import { lower } from '../../../fjs/ir/from_fast/module.f.js'
import { errorTable } from '../../../fjs/ir/from_fast/link/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../fjs/ir/from_fast/testlib.f.js'
import { readL1 } from '../../../fjs/ir/from_fast/bundle/module.mjs'
import { lifetime } from '../../../fjs/ir/lifetime/module.f.js'
import { jsTestHost } from '../../../fjs/ir/host/js/test/module.mjs'
import { loadAdmitting } from '../../../fjs/ir/l0/host/load.mjs'
import { emit as emitWasm } from '../../../fjs/ir/wasm/module.f.js'
import { emit, exportName, header } from '../../../fjs/ir/c/module.f.js'
import { layoutOf } from '../../../fjs/ir/wasm/layout.mjs'
import { admitted, written } from '../../../fjs/ir/c/host/text.mjs'
import * as programs from '../../../fjs/ir/benchmark/programs.f.js'

const here = path => new URL(path, import.meta.url)

const fromText = (url, table, runtime) => {
    const { fast, imports } = assertOk(sourceOf(readFileSync(url, 'utf8')))
    return assertOk(lower(table, runtime)(fast, imports))
}

const l1 = assertOk(readL1())
const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../fjs/wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
const runtime = { ...l1Runtime(errors), l1: assertOk(lower(l1Whole, l1Runtime(errors))(l1.fast, l1.imports)), paged: true }
const checked = assertOk(check(assertOk(lifetime(fromText(here('../../../fjs/ir/benchmark/programs.f.js'), {}, runtime)))))
const wasmBytes = new Uint8Array(write(emitWasm(checked, true, false)))
const wasm = new WebAssembly.Module(wasmBytes)

/** Each program and its arguments, as benchmark.run.mjs times them, but `callMany`. */
const cases = [
    ['sumTo', [10_000]],
    ['sumToAny', [10_000]],
    ['fib', [70]],
    ['readFields', [{ x: 2, y: 3 }, 10_000]],
    ['callLocal', [1_000]],
    ['shortOps', ['a', 10_000]],
    ['repeat', [1_000, '']],
    ['longArray', [64, 'ab']],
    ['bigSum', [1_000n, 1n]],
]

/** The driver: admits each case's arguments, writes each answer once, then times each call and its forget. */
const driver = [
    '#include <stdlib.h>',
    '#include <time.h>',
    '#include "host.h"',
    'static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }',
    'static int less(const void *a, const void *b) { double x = *(const double *)a, y = *(const double *)b; return x < y ? -1 : x > y; }',
    'static double samples[1 << 20];',
    '/* Nanoseconds a call takes: the median of batches of 10, after a warm-up of 20, for half a second. */',
    '#define TIME(call) do { \\',
    '    for (int k = 0; k < 20; k++) { fjsx_any_2e_forget(call); } \\',
    '    int n = 0; double end = now() + 5e8; \\',
    '    while (now() < end && n < (1 << 20)) { double t0 = now(); for (int k = 0; k < 10; k++) { fjsx_any_2e_forget(call); } samples[n++] = (now() - t0) / 10; } \\',
    '    qsort(samples, n, sizeof samples[0], less); printf("%.1f\\n", samples[n / 2]); } while (0)',
    'int main(void) {',
    '    static sigjmp_buf top;',
    '    fjs_catch = &top;',
    '    if (sigsetjmp(top, 1) != 0) {',
    '        uint64_t v;',
    '        if (sigsetjmp(top, 1) == 0 && fjs_thrown(&v)) { printf("throw "); fjs_write(stdout, v); printf("\\n"); } else { printf("trap: %s\\n", fjs_trap_reason); }',
    '        return 0;',
    '    }',
    '    fjs_start();',
    '    fjs_init();',
    ...cases.flatMap(([name, args], k) => [
        `    uint64_t a${k}[] = { ${args.map(admitted).join(', ')} };`,
        `    for (int j = 0; j < ${args.length}; j++) { fjs_root(a${k}[j]); }`,
        `    { uint64_t r = fjs_${name}(${args.map((_, j) => `a${k}[${j}]`).join(', ')}); fjs_write(stdout, r); printf("\\n"); fjsx_any_2e_forget(r); }`,
    ]),
    ...cases.map(([name, args], k) => `    TIME(fjs_${name}(${args.map((_, j) => `a${k}[${j}]`).join(', ')}));`),
    '    return 0;',
    '}',
    '',
].join('\n')

/** Nanoseconds a call of `f` takes, as benchmark.run.mjs times it. */
const time = f => {
    for (let k = 0; k < 20; k += 1) { f() }
    const samples = []
    const end = performance.now() + 500
    while (performance.now() < end) {
        const t0 = performance.now()
        for (let k = 0; k < 10; k += 1) { f() }
        samples.push((performance.now() - t0) / 10)
    }
    samples.sort((a, b) => a - b)
    return samples[samples.length >> 1] * 1e6
}

/** The program `name` as WASM on the JavaScript host: a call that takes and drops its result. */
const onV8 = (name, args) => {
    const { exports, host: h, first } = loadAdmitting((values, l) => jsTestHost(values, l.data, l.entries, undefined, l.scratch))(wasm, args)
    const drop = h.dropResult ?? h.imports.drop
    return () => {
        const r = exports[name](...first)
        const v = h.take(r)
        drop(r)
        return v
    }
}

/** The module's bytes without its `name` section, which our emitter writes before the data section, an order that wabt refuses. */
const unnamed = b => {
    const parts = [b.subarray(0, 8)]
    let p = 8
    const leb = () => {
        let r = 0, s = 0, x
        do { x = b[p++]; r |= (x & 0x7f) << s; s += 7 } while (x & 0x80)
        return r
    }
    while (p < b.length) {
        const start = p
        const id = b[p++]
        const n = leb()
        const body = p
        p += n
        if (id === 0) {
            const q = p
            p = body
            const len = leb()
            const named = new TextDecoder().decode(b.subarray(p, p + len)) === 'name'
            p = q
            if (named) { continue }
        }
        parts.push(b.subarray(start, p))
    }
    return Buffer.concat(parts)
}

/** wasm2c's C name of a WASM name, as wabt 1.0.39 mangles it, and back. */
const mangled = name => name.replace(/[^A-Za-z0-9_]/g, c => `0x${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)
const unmangled = name => name.replace(/0x([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))

/** The directory of wasm2c's runtime, `wasm-rt-impl.c`, of the wasm2c on the PATH, or `null`. */
const wasm2cRuntime = () => {
    const bin = (process.env.PATH ?? '').split(delimiter).map(d => join(d, 'wasm2c')).find(existsSync)
    if (bin === undefined) { return null }
    const root = dirname(dirname(realpathSync(bin)))
    const rt = join(root, 'share', 'wabt', 'wasm2c')
    return existsSync(join(rt, 'wasm-rt-impl.c')) ? { bin, rt, include: join(root, 'include') } : null
}

/**
 * The WASM build as wasm2c writes it, in `dir`, and a `program.h` that
 * names its exports as fjs/ir/c names them, so that the C host and the
 * driver build on it unchanged: `fjs_start` makes the memory and the table
 * that the module's layout asks for and instantiates it; each function that
 * the host gives but the memory's traps, as the C host's do. The sources to
 * build.
 */
const wasm2cSources = (w, dir) => {
    mkdirSync(dir)
    writeFileSync(join(dir, 'm.wasm'), unnamed(wasmBytes))
    const made = spawnSync(w.bin, ['-n', 'm', join(dir, 'm.wasm'), '-o', join(dir, 'm.c')], { encoding: 'utf8' })
    if (made.status !== 0) { throw new Error(`wasm2c: ${made.stderr}`) }
    const h = readFileSync(join(dir, 'm.h'), 'utf8')
    const exports = [...h.matchAll(/^(\w+) w2c_m_(\w+)\(w2c_m\*([^)]*)\);$/gm)]
    const imports = [...h.matchAll(/^(?:extern )?(\w+\*?) (w2c_(\w+?)_(\w+))\(struct w2c_\w+\*([^)]*)\);$/gm)]
    const host = `w2c_${imports[0][3]}`
    const { data, scratch, entries } = layoutOf(wasm)
    writeFileSync(join(dir, 'program.h'), [
        '#ifndef FJS_PROGRAM_H',
        '#define FJS_PROGRAM_H',
        '#include <stdint.h>',
        '#include <setjmp.h>',
        '#include "m.h"',
        `struct ${host} { wasm_rt_memory_t memory; wasm_rt_funcref_table_t table; u32 data_base, table_base; };`,
        'extern w2c_m fjsw_m;',
        `extern struct ${host} fjsw_h;`,
        'extern sigjmp_buf *fjs_catch;',
        'extern const char *fjs_trap_reason;',
        '__attribute__((noreturn)) void fjs_fail(const char *why);',
        'void fjs_start(void);',
        '#define fjs_memory_base() (fjsw_h.memory.data)',
        ...exports.map(([, , name, params]) => {
            const c = exportName(unmangled(name))
            return params.trim() === '' ? `#define ${c}() w2c_m_${name}(&fjsw_m)` : `#define ${c}(...) w2c_m_${name}(&fjsw_m, __VA_ARGS__)`
        }),
        ...(exports.some(([, , name]) => name === 'init') ? [] : ['#define fjs_init() ((void)0)']),
        '#endif',
        '',
    ].join('\n'))
    writeFileSync(join(dir, 'start.c'), [
        '#include <stdio.h>',
        '#include <stdlib.h>',
        '#include "program.h"',
        'w2c_m fjsw_m;',
        `struct ${host} fjsw_h;`,
        'sigjmp_buf *fjs_catch;',
        'const char *fjs_trap_reason;',
        'void fjs_fail(const char *why) { fjs_trap_reason = why; if (fjs_catch != NULL) { siglongjmp(*fjs_catch, 1); } fprintf(stderr, "trap with no catch: %s\\n", why); abort(); }',
        ...imports.map(([, result, symbol, , name, params]) => {
            const args = params.split(',').map(x => x.trim()).filter(x => x !== '').map((t, k) => `${t} a${k}`)
            const head = `${result} ${symbol}(struct ${host} *h${args.map(x => `, ${x}`).join('')})`
            return name === 'memory' ? `${head} { return &h->memory; }`
                : name === 'table' ? `${head} { return &h->table; }`
                : name === 'data_base' || name === 'table_base' ? `${head} { return &h->${name}; }`
                : `${head} { (void)h; fjs_fail("no host functions in this host"); }`
        }),
        'void fjs_start(void) {',
        '    wasm_rt_init();',
        `    fjsw_h.data_base = ${0x100};`,
        '    fjsw_h.table_base = 0;',
        `    wasm_rt_allocate_memory(&fjsw_h.memory, ${Math.ceil((0x100 + data + scratch) / 0x1_0000)}, 65536, false, WASM_DEFAULT_PAGE_SIZE);`,
        `    wasm_rt_allocate_funcref_table(&fjsw_h.table, ${entries}, ${entries});`,
        '    wasm2c_m_instantiate(&fjsw_m, &fjsw_h);',
        '}',
        '',
    ].join('\n'))
    return [join(dir, 'm.c'), join(dir, 'start.c'), join(w.rt, 'wasm-rt-impl.c'), join(w.rt, 'wasm-rt-mem-impl.c')]
}

const fmt = ns => ns >= 1e6 ? `${(ns / 1e6).toFixed(2)} ms` : ns >= 1e3 ? `${(ns / 1e3).toFixed(1)} µs` : `${ns.toFixed(0)} ns`

const hostDir = new URL('../../../fjs/ir/c/host/', import.meta.url).pathname
const dir = mkdtempSync(join(tmpdir(), 'fjs-bench-c-'))
try {
    writeFileSync(join(dir, 'program.c'), assertOk(emit(checked)))
    writeFileSync(join(dir, 'program.h'), assertOk(header(checked)))
    writeFileSync(join(dir, 'main.c'), driver)
    const compilers = ['clang', 'gcc'].filter(cc => spawnSync(cc, ['--version']).status === 0)
    const w = wasm2cRuntime()
    const ours = { name: 'C', sources: [join(dir, 'program.c')], includes: [dir] }
    const theirs = w === null ? [] : [{ name: 'wasm2c', sources: wasm2cSources(w, join(dir, 'w2c')), includes: [join(dir, 'w2c'), w.include, w.rt] }]
    const builds = [ours, ...theirs].flatMap(kind => compilers.flatMap(cc => ['-O2', '-O3'].map(o => ({ ...kind, label: `${kind.name}, ${cc} ${o}`, cc, o }))))
    const expected = cases.map(([name, args]) => written(programs[name](...args)))
    /** @type {Record<string, readonly number[]>} */
    const times = {}
    builds.forEach(({ label, cc, o, sources, includes }, n) => {
        const exe = join(dir, `build${n}`)
        const built = spawnSync(cc, ['-std=gnu11', o, '-ffp-contract=off', '-w', ...includes.map(x => `-I${x}`), `-I${hostDir}`, ...sources, join(hostDir, 'host.c'), join(dir, 'main.c'), '-o', exe, '-lm'], { encoding: 'utf8' })
        if (built.status !== 0) { throw new Error(`${label}: ${built.stderr}`) }
        const ran = spawnSync(exe, [], { encoding: 'utf8', maxBuffer: 1 << 24 })
        if (ran.status !== 0) { throw new Error(`${label}: ${ran.stderr}`) }
        const lines = ran.stdout.split('\n')
        cases.forEach(([name], k) => { if (lines[k] !== expected[k]) { throw new Error(`${label}: ${name} answers ${lines[k]}, not ${expected[k]}`) } })
        times[label] = cases.map((_, k) => Number(lines[cases.length + k]))
    })
    console.log(`Every program answers the bits of its JavaScript answer in each of ${builds.map(x => x.label).join('; ')}.`)
    if (w === null) { console.log('There is no wasm2c on the PATH: no wasm2c columns.') }
    console.log('')
    const best = (kind, k) => Math.min(...builds.filter(x => x.name === kind).map(x => times[x.label][k]))
    console.log(`| Program | JavaScript | WASM on V8 | ${builds.map(x => x.label).join(' | ')} | best C / WASM |${w === null ? '' : ' best wasm2c / WASM | best C / best wasm2c |'}`)
    console.log(`| --- | --- | --- | ${builds.map(() => '---').join(' | ')} | --- |${w === null ? '' : ' --- | --- |'}`)
    cases.forEach(([name, args], k) => {
        const v8 = onV8(name, args)
        if (written(v8()) !== expected[k]) { throw new Error(`${name}: WASM`) }
        const js = time(() => programs[name](...args))
        const tw = time(v8)
        const extra = w === null ? '' : ` ${(best('wasm2c', k) / tw).toFixed(2)} | ${(best('C', k) / best('wasm2c', k)).toFixed(2)} |`
        console.log(`| ${name} | ${fmt(js)} | ${fmt(tw)} | ${builds.map(x => fmt(times[x.label][k])).join(' | ')} | ${(best('C', k) / tw).toFixed(2)} |${extra}`)
    })
} finally {
    rmSync(dir, { recursive: true, force: true })
}
