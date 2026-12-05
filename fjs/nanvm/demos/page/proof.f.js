/**
 * Proofs for the WASM demo page, against an in-memory page: files by path,
 * a module whose exports are functions here, and a `sandbox` that calls its
 * thunk and reports no time.
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { Sandbox } from '../../../effects/common/types.ts'
 * @import { FetchText, Instantiate, InstantiateIr, IrInstance, JsHeapSize, WasmInstance } from '../../../effects/browser/types.ts'
 * @import { MemOperationMap } from '../../../effects/mock/types.ts'
 * @import { Element } from '../../../media/html/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 * @import { JsHeap, Runs, Sample, State } from './types.ts'
 */

import { tagged } from '../../../text/marked/module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { ioError, notImplemented } from '../../../effects/module.f.js'
import { run } from '../../../effects/mock/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { buildDirectory, decode, heapChange, init, initWithIr, irL0Path, irModulePath, irPlace, irMemoryRatio, irRatio, loadWithIr, memoryRatio, modulesReady, signedBytes, jsOutput, load, milliseconds, notPrecise, placeName, ratio, rounded, roundedBytes, runBoth, runIr, runJs, runWasm, rustMarkedPath, rustPath, samplePath, update, view, wasmDemo, wasmPath, watPath } from './module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { toJson } from '../../../media/json/module.f.js'

/** @type {(text: string) => Sample['program']} */
const writes = text => () => ({
    command: 'write',
    payload: ['stdout', utf8(text)],
    continuation: () => () => ['ok', undefined],
})

/** A sample writing `hi` to standard output and `no` to standard error. @type {Sample} */
const hi = {
    place: { name: 'hi', directory: 'fjs/nanvm/demos/hi' },
    program: () => ({
        command: 'write',
        payload: ['stderr', utf8('no')],
        continuation: () => writes('hi')(),
    }),
}

/**
 * A module whose `hi` export loads, or throws for `loads` false, and whose
 * run writes `bytes`, or throws for none.
 *
 * @type {(bytes: readonly number[] | null, loads?: boolean) => WasmInstance}
 */
const instance = (bytes, loads = true) => ({
    exports: {
        hi: () => loads ? 0 : -1,
        run_sample: () => bytes === null ? -1 : bytes.length,
        output_byte: (/** @type {number} */ i) => bytes === null ? 0 : bytes[Number(i)],
        memory: { buffer: { byteLength: 0x1_0000 } },
    },
    startup: 2,
})

/** What a mock export answers to stand for a throw. */
const throws = {}

/** A thunk's answer as `sandbox` reports it. @type {(value: unknown) => Result<unknown, unknown>} */
const thrown = value => value === throws ? error('boom') : ok(value)

/**
 * The page's operations. A path in `files` is a text, `wasm` is the module,
 * and anything else is not found. `sandbox` is `null` for a page that does not
 * implement it, and `thrown` for a thunk that throws. `heap` is what the heap
 * reads, every time: `null` for a browser that does not report it.
 *
 * @type {(files: StringMap<string>, wasm: WasmInstance | null, sandbox?: 'ok' | 'notImplemented' | 'thrown', heap?: number | null | 'notImplemented', ir?: IrInstance | null) => MemOperationMap<FetchText | Instantiate | InstantiateIr | Sandbox | JsHeapSize, null>}
 */
const page = (files, wasm, sandbox = 'ok', heap = 1024, ir = null) => ({
    fetchText: path => s => {
        const text = entry(files, path)
        return [s, text === undefined ? error(ioError({ message: `${path}: HTTP 404` })) : ok(text)]
    },
    instantiate: path => s => [s, wasm === null ? error(ioError({ message: `${path}: HTTP 404` })) : ok(wasm)],
    instantiateIr: (_l0, _program, _name) => s => [s, ir === null ? error(ioError({ message: 'IR: HTTP 404' })) : ok(ir)],
    sandbox: f => s => [s,
        sandbox === 'notImplemented' ? error(notImplemented('sandbox'))
        : sandbox === 'thrown' ? ok({ result: error('boom'), duration: 0 })
        : /** @type {any} */ (ok({ result: thrown(f()), duration: 1 }))],
    jsHeapSize: () => s => [s, heap === 'notImplemented' ? error(notImplemented('jsHeapSize')) : ok(heap)],
})

/** @type {<T>(map: MemOperationMap<FetchText | Instantiate | InstantiateIr | Sandbox | JsHeapSize, null>) => (effect: Effect<FetchText | Instantiate | InstantiateIr | Sandbox | JsHeapSize, T, never>) => T} */
const perform = map => effect => {
    const [, result] = run(map)(null)(effect)
    assert(result[0] === 'ok')
    return result[1]
}

const files = { '/fjs/nanvm/demos/hi/sample.f.js': 'export default 1', [`/${rustMarkedPath('hi')}`]: `${tagged('keyword')('pub')} ${tagged('keyword')('fn')} module() {}`, [`/${watPath('hi')}`]: `(${tagged('keyword')('module')})` }

/** Every loaded state. @type {State} */
const ready = perform(page(files, instance([0x68, 0x69])))(load(hi.place))

/** @type {(e: Element) => string} */
const text = e => toJson(e)

export const proof = {
    paths: () => {
        assertEq(samplePath('spec/operators/comma'), 'spec/operators/comma/sample.f.js')
        assertEq(rustPath('hello'), 'nanvm/demos/gen.samples/hello.native.rs')
        assertEq(placeName({ name: 'hello', directory: 'spec/hello' }), 'hello')
        assertEq(rustMarkedPath('hello'), 'nanvm/demos/wasm/hello.rs.marked')
        assertEq(wasmPath, `${buildDirectory}/nanvm_demos.wasm`)
        assertEq(watPath('hello'), `${buildDirectory}/hello.wat.marked`)
        assertEq(irL0Path, `${buildDirectory}/nanvm_l0_wasm.wasm`)
        assertEq(irModulePath('collatz'), `${buildDirectory}/collatz.ir.wasm`)
        assertStructurallySame(irPlace('sort'), { l0Path: irL0Path, modulePath: irModulePath('sort'), exportName: 'run' })
        assertEq(init.ir, null)
    },
    load: () => {
        assertStructurallySame(ready.source, ok('export default 1'))
        assertStructurallySame(ready.rust, ok([['pub', 'keyword'], [' '], ['fn', 'keyword'], [' module() {}']]))
        // The disassembly's words with their kinds, read back from its tags.
        assertStructurallySame(ready.wat, ok([['('], ['module', 'keyword'], [')']]))
        assertEq(ready.wasm[0], 'ok')
        assertEq(ready.ir, null)
        assertEq(ready.runs, null)
        // A file that does not arrive is the reason it is not shown.
        const missing = perform(page({}, null))(load(hi.place))
        assertStructurallySame(missing.source, error(`/fjs/nanvm/demos/hi/sample.f.js: HTTP 404`))
        assertStructurallySame(missing.wasm, error(`/${wasmPath}: HTTP 404`))
        // An IR route loads L0 and the program module.
        /** @type {IrInstance} */
        const ir = { invoke: () => ({ value: 'hi\n', memory: 0x1_0000, growth: 0, time: 1 }), startup: 3 }
        const withIr = perform(page(files, instance([0x68, 0x69]), 'ok', 1024, ir))(loadWithIr(hi.place, irPlace('hi')))
        assertEq(withIr.ir?.[0], 'ok')
    },
    decode: () => {
        assertStructurallySame(decode([0x68, 0x69]), ok('hi'))
        assertStructurallySame(decode([0xff]), error('the output is not UTF-8'))
    },
    jsOutput: () => {
        // Standard output only.
        assertStructurallySame(jsOutput(hi.program), ok('hi'))
        assertStructurallySame(jsOutput(() => () => error('x')), error('the program failed: x'))
    },
    runJs: () => {
        const r = perform(page({}, null))(runJs(hi.program))
        assert(r[0] === 'ok')
        assertStructurallySame(r[1], { output: ok('hi'), time: 1, heap: { before: 1024, after: 1024 } })
        // A browser without the heap, as every one but Chromium is, and a page
        // that does not implement reading it.
        const noHeap = perform(page({}, null, 'ok', null))(runJs(hi.program))
        assert(noHeap[0] === 'ok')
        assertEq(noHeap[1].heap, null)
        const notImplementedHeap = perform(page({}, null, 'ok', 'notImplemented'))(runJs(hi.program))
        assert(notImplementedHeap[0] === 'ok')
        assertEq(notImplementedHeap[1].heap, null)
        assertStructurallySame(perform(page({}, null, 'thrown'))(runJs(hi.program)), error('it threw: boom'))
        assertStructurallySame(perform(page({}, null, 'notImplemented'))(runJs(hi.program)), error('operation not implemented: sandbox'))
    },
    runWasm: () => {
        assertStructurallySame(
            perform(page({}, null))(runWasm('hi')(instance([0x68, 0x69]))),
            ok({ run: { output: ok('hi'), time: 1 }, memory: 0x1_0000, growth: 0 }))
        const threw = perform(page({}, null))(runWasm('hi')(instance(null)))
        assert(threw[0] === 'ok')
        assertStructurallySame(threw[1].run.output, error('the sample threw'))
        assertStructurallySame(perform(page({}, null))(runWasm('hi')(instance([], false))), error('the sample threw while loading'))
        // A throw while loading, and one while running.
        assertStructurallySame(perform(page({}, null, 'thrown'))(runWasm('hi')(instance([]))), error('it threw: boom'))
        const running = instance([])
        assertStructurallySame(
            perform(page({}, null))(runWasm('hi')({ ...running, exports: { ...running.exports, run_sample: () => throws } })),
            error('it threw: boom'))
        assertStructurallySame(
            perform(page({}, null))(runWasm('other')(instance([]))),
            error('the module does not export other, run_sample, output_byte and memory'))
    },
    runBoth: () => {
        const both = perform(page({}, null))(runBoth(hi)(ready))
        assert(both.runs !== null)
        assertEq(both.runs.js[0], 'ok')
        assertEq(both.runs.wasm[0], 'ok')
        // With no module, the JavaScript run still happens.
        const loading = perform(page({}, null))(runBoth(hi)(init))
        assertStructurallySame(loading.runs?.wasm, error('the module has not loaded yet'))
        const failed = perform(page({}, null))(runBoth(hi)({ ...init, wasm: error('gone') }))
        assertStructurallySame(failed.runs?.wasm, error('gone'))
        // IR still loading, or refused: Run still times JavaScript and Rust→WASM.
        /** @type {IrInstance} */
        const irInst = { invoke: () => ({ value: 'hi', memory: 0x1_0000, growth: 0, time: 1 }), startup: 3 }
        const irLoading = perform(page({}, null))(runBoth({ ...hi, ir: irPlace('hi') })({ ...ready, ir: ['loading'] }))
        assertStructurallySame(irLoading.runs?.ir, error('the IR module has not loaded yet'))
        const irFailed = perform(page({}, null))(runBoth({ ...hi, ir: irPlace('hi') })({ ...ready, ir: error('gone') }))
        assertStructurallySame(irFailed.runs?.ir, error('gone'))
        const irOk = perform(page({}, null, 'ok', 1024, irInst))(runBoth({ ...hi, ir: irPlace('hi') })({ ...ready, ir: ok(irInst) }))
        assertEq(irOk.runs?.ir?.[0], 'ok')
    },
    runIr: () => {
        /** @type {IrInstance} */
        const irInst = { invoke: () => ({ value: 'hi', memory: 0x1_0000, growth: 0, time: 1 }), startup: 3 }
        assertStructurallySame(
            perform(page({}, null, 'ok', 1024, irInst))(runIr(irInst)),
            ok({ run: { output: ok('hi'), time: 1 }, memory: 0x1_0000, growth: 0 }))
        // A non-string export is refused, not stringified.
        const notString = { invoke: () => ({ value: 1, memory: 0, growth: 0, time: 1 }), startup: 0 }
        assertStructurallySame(
            perform(page({}, null))(runIr(notString)),
            ok({ run: { output: error('the IR export answered number, not a string'), time: 1 }, memory: 0, growth: 0 }))
        // Sandbox refusal and a throw inside invoke.
        assertStructurallySame(perform(page({}, null, 'notImplemented'))(runIr(irInst)), error('operation not implemented: sandbox'))
        assertStructurallySame(perform(page({}, null, 'thrown'))(runIr(irInst)), error('it threw: boom'))
    },
    milliseconds: () => assertEq(milliseconds(1.54), '1.5 ms'),
    ratio: () => {
        /** @type {(js: number, wasm: number) => Runs} */
        const runs = (js, wasm) => ({ js: ok({ output: ok(''), time: js, heap: null }), wasm: ok({ run: { output: ok(''), time: wasm }, memory: 0, growth: 0 }) })
        assertEq(ratio(runs(4, 10)), '2.5×')
        // A JavaScript time the clock reads as `0`, and a run that failed.
        assertEq(ratio(runs(0, 10)), 'Not available')
        assertEq(ratio({ ...runs(4, 10), wasm: error('no wasm') }), 'Not available')
        // A run whose output failed: the program failed, or wrote no UTF-8.
        assertEq(ratio({ ...runs(4, 10), js: ok({ output: error('the program failed: x'), time: 4, heap: null }) }), 'Not available')
        assertEq(ratio({ ...runs(4, 10), wasm: ok({ run: { output: error('the sample threw'), time: 10 }, memory: 0, growth: 0 }) }), 'Not available')
        // Outputs that differ.
        assertEq(ratio({ ...runs(4, 10), wasm: ok({ run: { output: ok('other'), time: 10 }, memory: 0, growth: 0 }) }), 'Not available')
    },
    memoryRatio: () => {
        /** @type {(heap: JsHeap | null, growth: number) => Runs} */
        const runs = (heap, growth) => ({ js: ok({ output: ok(''), time: 1, heap }), wasm: ok({ run: { output: ok(''), time: 1 }, memory: 0x2_0000, growth }) })
        assertEq(memoryRatio(runs({ before: 1000, after: 3000 }, 5000)), '2.5×')
        // Linear memory that did not grow was reused, not unused.
        assertEq(memoryRatio(runs({ before: 1000, after: 3000 }, 0)), 'Not available')
        // No heap: no line at all.
        assertEq(memoryRatio(runs(null, 5000)), null)
        // A heap a collection shrank, or that did not move, gives no comparison.
        assertEq(memoryRatio(runs({ before: 3000, after: 1000 }, 5000)), 'Not available')
        assertEq(memoryRatio(runs({ before: 1000, after: 1000 }, 5000)), 'Not available')
        // Runs that failed, or wrote different outputs.
        const grown = runs({ before: 1000, after: 3000 }, 5000)
        assertEq(memoryRatio({ ...grown, wasm: error('no wasm') }), 'Not available')
        // A JavaScript run that failed leaves no reading, in any browser.
        assertEq(memoryRatio({ ...grown, js: error('no js') }), null)
        assertEq(memoryRatio({ ...grown, wasm: ok({ run: { output: ok('other'), time: 1 }, memory: 0, growth: 5000 }) }), 'Not available')
        // Rounded readings say so only where the comparison would otherwise stand.
        const roundedHeap = { before: 15_200_000, after: 15_300_000 }
        assertEq(memoryRatio(runs(roundedHeap, 5000)), notPrecise)
        assertEq(memoryRatio(runs(roundedHeap, 0)), 'Not available')
        assertEq(memoryRatio({ ...runs(roundedHeap, 5000), wasm: error('no wasm') }), 'Not available')
        assertEq(memoryRatio({ ...runs(roundedHeap, 5000), wasm: ok({ run: { output: ok('other'), time: 1 }, memory: 0, growth: 5000 }) }), 'Not available')
    },
    irMemoryRatio: () => {
        /** @type {(heap: JsHeap | null, growth: number) => Runs} */
        const runs = (heap, growth) => ({
            js: ok({ output: ok(''), time: 1, heap }),
            wasm: ok({ run: { output: ok(''), time: 1 }, memory: 0, growth: 0 }),
            ir: ok({ run: { output: ok(''), time: 1 }, memory: 0x2_0000, growth }),
        })
        assertEq(irMemoryRatio(runs({ before: 1000, after: 3000 }, 5000)), '2.5×')
        assertEq(irMemoryRatio(runs({ before: 1000, after: 3000 }, 0)), 'Not available')
        assertEq(irMemoryRatio(runs(null, 5000)), null)
        // No IR route: no line.
        assertEq(irMemoryRatio({ js: ok({ output: ok(''), time: 1, heap: { before: 1000, after: 3000 } }), wasm: ok({ run: { output: ok(''), time: 1 }, memory: 0, growth: 0 }) }), null)
        const grown = runs({ before: 1000, after: 3000 }, 5000)
        assertEq(irMemoryRatio({ ...grown, ir: error('no ir') }), 'Not available')
        assertEq(irMemoryRatio({ ...grown, js: error('no js') }), null)
        assertEq(irMemoryRatio({ ...grown, ir: ok({ run: { output: ok('other'), time: 1 }, memory: 0, growth: 5000 }) }), 'Not available')
    },
    roundedBytes: () => {
        // Three significant digits from Chromium's least bucket up, as Chromium reports by default.
        assert(roundedBytes(10_000_000))
        assert(roundedBytes(15_200_000))
        assert(roundedBytes(2_340_000_000))
        // A precise reading, and a small one, which Chromium never rounds to.
        assert(!roundedBytes(15_200_001))
        assert(!roundedBytes(4_132_778))
        assert(!roundedBytes(3000))
        assert(rounded({ before: 15_200_000, after: 15_300_000 }))
        // One precise reading is enough to show the change.
        assert(!rounded({ before: 15_200_000, after: 15_200_123 }))
        assert(!rounded({ before: 4_132_778, after: 44_100_946 }))
    },
    signedBytes: () => {
        assertEq(signedBytes(65536), '+65536 bytes')
        assertEq(signedBytes(-1), '-1 bytes')
        assertEq(signedBytes(0), '+0 bytes')
    },
    view: () => {
        // Before loading: no startup and no runs; Run stays disabled with a note.
        const first = text(view('hi')(init))
        assert(first.includes('Loading…'))
        assert(first.includes('Waiting for modules to finish loading…'))
        assert(!modulesReady(init))
        assert(modulesReady(ready))
        // A refused module still enables Run so JavaScript can run.
        assert(modulesReady({ ...ready, wasm: error('gone') }))
        assert(modulesReady({ ...ready, ir: error('no ir') }))
        assert(!first.includes('startup'))
        assert(!first.includes('"JavaScript"'))
        // Loaded, run, and an empty output said in words.
        const both = perform(page({}, null))(runBoth(hi)(ready))
        const shown = text(view('hi')(both))
        assert(shown.includes('Rust→WASM startup (fetch, compile and instantiate): 2.0 ms'))
        assert(shown.includes('Running time: 1.0 ms'))
        assert(shown.includes('Linear memory of the module so far: 65536 bytes'))
        assert(shown.includes('Linear memory added by the run: +0 bytes'))
        // The heap did not grow in this mock, so there is no comparison.
        assert(shown.includes('Memory the Rust→WASM run added, as a multiple of the JavaScript heap’s growth (Chromium): Not available'))
        assert(shown.includes('Change in the whole page’s JavaScript heap across the run (Chromium): +0 bytes, 1024 → 1024'))
        // No heap line where the browser does not report it.
        const noHeap = text(view('hi')(perform(page({}, null, 'ok', null))(runBoth(hi)(ready))))
        assert(!noHeap.includes('JavaScript heap'))
        assert(!noHeap.includes('Memory the Rust→WASM run added'))
        assert(!noHeap.includes('Not available') && !noHeap.includes('Memory: '))
        assertEq(heapChange({ before: 1024, after: 512 }), '-512 bytes, 1024 → 512')
        // Chromium's rounded readings: the heap line says so, with no figure. The linear memory
        // did not grow in this mock, so the comparison is not available whatever the readings.
        const roundedShown = text(view('hi')(perform(page({}, null, 'ok', 15_200_000))(runBoth(hi)(ready))))
        assert(roundedShown.includes(`Change in the whole page’s JavaScript heap across the run (Chromium): ${notPrecise}`))
        assert(roundedShown.includes('Memory the Rust→WASM run added, as a multiple of the JavaScript heap’s growth (Chromium): Not available'))
        assert(!roundedShown.includes('15200000'))
        assert(shown.includes('Rust→WASM running time, as a multiple of the JavaScript one: 1.0×'))
        assert(shown.includes('pub fn module() {}'))
        // The Rust is coloured, and its copy is the plain text.
        assert(shown.includes('["span",{"data-token":"keyword"},"pub"]'))
        const empty = text(view('hi')({ ...ready, runs: { js: ok({ output: ok(''), time: 0, heap: null }), wasm: ok({ run: { output: error('the sample threw'), time: 0 }, memory: 0, growth: 0 }) } }))
        assert(empty.includes('(empty)'))
        assert(empty.includes('the sample threw'))
        // Runs that could not happen, and files that did not arrive.
        const refused = text(view('hi')({ ...init, source: error('lost'), runs: { js: error('no js'), wasm: error('no wasm') } }))
        assert(refused.includes('lost'))
        assert(refused.includes('no js'))
        assert(refused.includes('no wasm'))
        // Three-route copy when the page has an IR module.
        /** @type {IrInstance} */
        const irInst = { invoke: () => ({ value: 'hi', memory: 0x1_0000, growth: 0x1_0000, time: 1 }), startup: 3 }
        const irReady = { ...ready, ir: ok(irInst) }
        const three = text(view('hi')(perform(page(files, instance([0x68, 0x69]), 'ok', 1024, irInst))(runBoth({ ...hi, ir: irPlace('hi') })(irReady))))
        assert(three.includes('IR→WASM startup (fetch and compile L0 + program): 3.0 ms'))
        assert(three.includes('WebAssembly (IR → NaNVM, linkAny and linkString)'))
        assert(three.includes('Linear memory of the module so far: 65536 bytes'))
        assert(three.includes('Linear memory added by the run: +65536 bytes'))
        assert(three.includes('IR→WASM running time, as a multiple of the JavaScript one'))
        assert(three.includes('Memory the IR→WASM run added, as a multiple of the JavaScript heap’s growth (Chromium): Not available'))
        assertEq(irRatio({ js: ok({ output: ok('hi'), time: 2, heap: null }), wasm: ok({ run: { output: ok('hi'), time: 4 }, memory: 0, growth: 0 }), ir: ok({ run: { output: ok('hi'), time: 6 }, memory: 0, growth: 0 }) }), '3.0×')
        assertEq(irRatio({ js: ok({ output: ok('hi'), time: 2, heap: null }), wasm: ok({ run: { output: ok('hi'), time: 4 }, memory: 0, growth: 0 }) }), null)
        assertStructurallySame(
            perform(page({}, null, 'ok', 1024, irInst))(runIr(irInst)),
            ok({ run: { output: ok('hi'), time: 1 }, memory: 0x1_0000, growth: 0x1_0000 }))
    },
    update: () => {
        const map = page(files, instance([0x68, 0x69]))
        const loaded = perform(map)(update(hi)(init)({ kind: 'start' }))
        assertEq(loaded.source[0], 'ok')
        assert(perform(map)(update(hi)(loaded)({ kind: 'click', name: 'run' })).runs !== null)
        assertEq(perform(map)(update(hi)(loaded)({ kind: 'click', name: 'other' })), loaded)
        assertEq(perform(map)(update(hi)(loaded)({ kind: 'input', name: 'x', value: '' })), loaded)
        // An IR sample's start loads L0 and the program module.
        /** @type {IrInstance} */
        const irInst = { invoke: () => ({ value: 'hi', memory: 0x1_0000, growth: 0, time: 1 }), startup: 3 }
        const irMap = page(files, instance([0x68, 0x69]), 'ok', 1024, irInst)
        const withIr = perform(irMap)(update({ ...hi, ir: irPlace('hi') })(initWithIr)({ kind: 'start' }))
        assertEq(withIr.ir?.[0], 'ok')
    },
    wasmDemo: () => {
        const demo = wasmDemo(hi)
        assertEq(demo.init, init)
        assert(text(demo.view(init)).includes('Run'))
        assert(text(demo.view(init)).includes('two ways'))
        assertEq(assertNotNullish(demo.wait)(init), 'timing JavaScript and Rust→WASM…')
        const withIr = wasmDemo({ ...hi, ir: irPlace('hi') })
        assertEq(withIr.init.ir?.[0], 'loading')
        assert(text(withIr.view(withIr.init)).includes('three ways'))
        assertEq(assertNotNullish(withIr.wait)(withIr.init), 'timing JavaScript, Rust→WASM, and IR…')
    },
}
