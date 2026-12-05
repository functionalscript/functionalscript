/**
 * A code output is written from the module's value: nothing of its
 * initialization is left, and what a function computes the same way in
 * every call is computed. A module that fails is written as the `throw` of
 * what it failed with. The helpers are the command proof's own.
 */

import { _compileMarked, compileFile, noRuntime } from './module.f.js'
import { compileSource, graphSource, readOutput } from './proof.f.js'
import { errorMessage } from '../effects/module.f.js'
import { virtualAt } from '../effects/node/virtual/module.f.js'
import { utf8 } from '../text/module.f.js'
import { source as refMapSource } from './parser/ref_map/module.f.js'
import { toText } from '../text/marked/module.f.js'
import { entry } from '../types/object/entry/module.f.js'
import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../asserts/module.f.js'

export const proof = {
    jsFileAndMarked: () => {
        const run = virtualAt({
            'input.f.js': [utf8('const folded = 1 + 2; export default left => right => [left + +right, left - -right, folded];')],
            'input.json': [utf8('{"a":[1,"雪"]}')],
        })
        for (const graph of [false, true]) {
            const closure = graph ? 'const $0=1+2;export default ($1)=>($2)=>[$1+ +$2,$1- -$2,$0];'
                : 'export default (($0)=>(($1)=>($2)=>[$1+ +$2,$1- -$2,$0]))(3);'
            for (const [input, expected] of [['input.f.js', closure], ['input.json', 'export default {"a":[1,"雪"]};']]) {
                for (const path of ['output.js', 'output.mjs']) {
                    const runs = assertOk(assertOk(run(_compileMarked(noRuntime, graph)(input, path))[1]))
                    const text = toText(runs)
                    assert(runs.some(([, kind]) => kind === 'keyword'))
                    assertEq(text, expected)
                    const [written, result] = run(compileFile(noRuntime, graph)(input, path))
                    assertOk(result)
                    assertStructurallySame(entry(written.root, path), [utf8(text)])
                }
            }
        }
    },
    rustFileAndMarked: () => {
        const run = virtualAt({ 'input.f.js': [utf8('export default [1 + 2, "雪"];')] })
        const refused = virtualAt({ 'input.f.js': [utf8('export default 1 == 1;')] })
        for (const graph of [false, true]) {
            for (const path of ['output.rs', 'output.native.rs']) {
                const marked = _compileMarked(noRuntime, graph)('input.f.js', path)
                const file = compileFile(noRuntime, graph)('input.f.js', path)
                const runs = assertOk(assertOk(run(marked)[1]))
                const text = toText(runs)
                assert(runs.some(([, kind]) => kind === 'keyword'))
                assertEq(text.includes(' + '), graph)
                assert(text.includes('pub fn module() -> Result<Any<A>, Any<A>>'))
                const [written, result] = run(file)
                assertOk(result)
                assertStructurallySame(entry(written.root, path), [utf8(text)])

                const diagnostic = assertError(assertOk(refused(marked)[1]))
                const [state, failure] = refused(file)
                assertEq(diagnostic, 'input.f.js - error: == AST-to-FAST conversion is not implemented')
                assertEq(errorMessage(assertError(failure)), diagnostic)
                assertEq(entry(state.root, path), undefined)
            }
        }
    },
    initialized: () => {
        // the access is read, as the data output reads it
        assertEq(compileSource('const a = { b: 1 }; export default a.b;')('output.js'), 'export default 1;')
        const rust = compileSource('const a = { b: 1 }; export default a.b;')('output.rs')
        assert(rust.includes('StaticAny::Number(f64::from_bits(0x3ff0000000000000))'), rust)
        assert(!rust.includes('Any::dot'), rust)
        // the same program from its graph keeps the access
        assertEq(graphSource('const a = { b: 1 }; export default a.b;')('output.js'), 'export default {"b":1}.b;')
    },
    precomputed: () => {
        // `table(3)` reads no argument of `at`, so the table is made
        // here and the function that made it is gone
        assertEq(
            compileSource('const table = n => [n, n * n]; export const at = i => table(3)[Number(i)];')('output.js'),
            'const $0=[3,9];export const at=($1)=>$0[Number($1)];')
    },
    failedInitialization: () => {
        // a failed initialization is as much computed: the output throws
        // what the module failed with, and holds nothing else of it
        assertEq(compileSource('export default null.x;')('output.js'), 'throw undefined;')
        assert(compileSource('export default null.x;')('output.rs').includes('    Err(Nullish::Undefined.to_any())\n'))
        const source = 'const f = (a, b) => x => [a, b, x]; const s = [1]; throw { g: f(s, s), m: "boom" };'
        assertEq(compileSource(source)('output.js'), 'const $0=[1];throw {"g":($1)=>[$0,$0,$1],"m":"boom"};')
    },
    importedFailure: () => {
        // a module fails with what a module it imports throws
        const root = {
            'input.f.js': [utf8('import a from "./a.f.js"; export default [a];')],
            'a.f.js': [utf8('throw "message from a";')],
        }
        const [state, result] = virtualAt(root)(compileFile(noRuntime)('input.f.js', 'output.js'))
        assertOk(result)
        assertEq(readOutput(state.root, 'output.js'), 'throw "message from a";')
    },
    document: () => {
        // a JSON document computes nothing, so both routes write it alike
        const root = { 'input.json': [utf8('{"a":[1,2]}')] }
        const [written] = virtualAt(root)(compileFile(noRuntime)('input.json', 'output.js'))
        const [graph] = virtualAt(root)(compileFile(noRuntime, true)('input.json', 'output.js'))
        assertEq(readOutput(written.root, 'output.js'), 'export default {"a":[1,2]};')
        assertEq(readOutput(graph.root, 'output.js'), 'export default {"a":[1,2]};')
    },
    // A reference map is written as a reference map: the built-in and the
    // calls that set its keys. So the output, compiled again, is the same
    // text, however often, and never a function that only answers alike.
    referenceMap: () => {
        const program = `${refMapSource}const a = [1]; const f = x => x;
            const m = empty(a, 'A')[1]({}, 'B')[1](f, 'F')[1](a, 'A2')[1];
            export default [m, a, f, m(a)[0], k => m(k)[0]];`
        const first = compileSource(program)('output.js')
        assertEq(first.split('new WeakMap()').length, 2, first)
        // every call that set a key is there, the newest last
        for (const call of ['$0($24,"A")', '({},"B")', '($25,"F")', '($24,"A2")']) { assert(first.includes(call), first) }
        assert(first.endsWith('export default [$27,$24,$25,"A2",($28)=>$27($28)[0]];'), first)
        let text = first
        for (let i = 0; i < 4; i += 1) {
            text = compileSource(text)('output.js')
            assertEq(text, first)
        }
        // the map alone, and one a function captures
        const empty = compileSource(`${refMapSource}export default empty;`)('output.js')
        assertEq(compileSource(empty)('output.js'), empty)
        assertEq(empty.split('new WeakMap()').length, 2, empty)
        const captured = compileSource(`${refMapSource}const k = {}; const m = empty(k, 1)[1]; export const get = x => m(x)[0];`)('output.js')
        assertEq(captured.split('new WeakMap()').length, 2, captured)
        assertEq(compileSource(captured)('output.js'), captured)
    },
    capturedOnce: () => {
        // two captures of one value are one, as a source function's are
        const source = 'const pair = (a, b) => x => [a, b, x]; const s = [1]; export default pair(s, s);'
        assertEq(compileSource(source)('output.js'), 'const $0=[1];export default ($1)=>[$0,$0,$1];')
    },
}
