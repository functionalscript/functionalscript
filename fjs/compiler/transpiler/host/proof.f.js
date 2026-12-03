/**
 * The host loader answers what the present loader does: each program is
 * interpreted by both, and the two answers, the export object or the
 * failure, are compared as evaluated EDAG. The programs are those
 * [`../proof.f.js`](../proof.f.js) interprets.
 *
 * @import { Dir } from '../../../effects/node/virtual/types.ts'
 * @import { Exp } from '../../../edag/types.ts'
 * @import { RuntimeLoad as PresentLoad } from '../../types.ts'
 * @import { RuntimeLoad } from './types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 * @import { SourceError } from '../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { EdagValue, Runtime } from '../../../edag/value/types.ts'
 * @import { Object as HostObject } from '../../../edag/host/types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { vm as presentVm } from '../../../edag/amnesia/module.f.js'
import { vm } from '../../../edag/host/amnesia/module.f.js'
import { fromEdag } from '../../../edag/host/fixture/module.f.js'
import { read } from '../../../edag/host/property/module.f.js'
import { read as presentRead } from '../../../edag/value/property/module.f.js'
import { pureOk } from '../../../effects/module.f.js'
import { virtualAt } from '../../../effects/node/virtual/module.f.js'
import runtimeEdag from '../../../js/runtime/gen.edag.js'
import { utf8 } from '../../../text/module.f.js'
import { isArray } from '../../../types/array/module.f.js'
import { definedEntries } from '../../../types/object/module.f.js'
import { interpret as present, noRuntime as noPresentRuntime } from '../module.f.js'
import { interpret, noRuntime } from './module.f.js'

/** A tree of sources. @type {(files: StringMap<string>) => Dir} */
const tree = files => Object.fromEntries(definedEntries(files).map(([path, text]) => [path, [utf8(text)]]))

/**
 * Both loaders' answers for the program at `path`, the same one: the host
 * loader's is returned.
 *
 * @type {(files: StringMap<string>, path?: string, load?: RuntimeLoad, presentLoad?: PresentLoad) => Result<EdagValue, SourceError>}
 */
const agrees = (files, path = 'main', load = noRuntime, presentLoad = noPresentRuntime) => {
    const root = tree(files)
    const answer = virtualAt(root)(interpret(load)(path))[1]
    assertStructurallySame(answer, virtualAt(root)(present(presentLoad)(path))[1])
    return answer
}

const graph = /** @type {Exp} */ (/** @type {unknown} */ (runtimeEdag))

/** The common runtime as each stack loads it, with no runtime as its bootstrap requires. */
const common = /** @type {const} */ ([
    pureOk(/** @type {HostObject} */ (assertOk(read(vm({ frame: [], args: [] })(graph), 'runtime')))),
    pureOk(/** @type {Runtime} */ (assertOk(presentRead(presentVm({ frame: [], args: [] })(graph), 'runtime')))),
])

export const proof = /** @type {const} */ ({
    runtime: () => {
        // a runtime given reaches every module loaded, and without one the
        // call fails the dependency's initialization
        const dot = /** @type {const} */ (['{}', [[':', 'dot', ['=>', 2, [], ['?:', ['===', ['arg', 1], 'startsWith'], ['()', ['=>', 1, [], ['=>', 0, [['arg', 0]], ['frame', 0]]], [['arg', 0]]], ['undefined']]]]]])
        const files = /** @type {const} */ ({
            'main.f.js': "import d from './dep.f.js'; export default [d, 'xy'.startsWith('x')];",
            'dep.f.js': "export default 'abc'.startsWith('b');",
        })
        const [kind] = agrees(files, 'main.f.js', pureOk(/** @type {HostObject} */ (fromEdag(dot))), pureOk(dot))
        assertEq(kind, 'ok')
        const [failed] = agrees(files, 'main.f.js')
        assertEq(failed, 'error')
    },
    commonRuntime: () => {
        // the bodies the package's runtime holds, run over host values
        const [load, presentLoad] = common
        for (const body of /** @type {const} */ ([
            '[1,2].map(x=>x+1)',
            '[[1],[2,3]].concat([4],5)',
            '[1,2,3].reduce((a,x)=>a+x,0)',
            '["a","b"].reduceRight((a,x)=>a+x,"")',
            '[3,1,2].toSorted((a,b)=>a-b)',
            '[1,2,3].filter(x=>x>1).flatMap(x=>[x,x])',
            'Object.entries({a:1,b:[2]})',
            '"a,b".split(",").join("-")',
        ])) {
            const [kind] = agrees({ main: `export default ${body};` }, 'main', load, presentLoad)
            assertEq(kind, 'ok', body)
        }
    },
    programs: () => {
        for (const source of /** @type {const} */ ([
            'const f=x=>x+1; export default f(41);',
            'export default false ? null.x : 6*7;',
            'const add=x=>y=>x+y; export default add(2)(3);',
            'export const callback=x=>x; export default 42;',
            'export const u=undefined; export default [u, null, -0, 1n, "s"];',
            'const even=n=>n===0?true:odd(n-1); const odd=n=>n===0?false:even(n-1); export default [even, odd, even(4)];',
            'const shared=[]; export default { a: shared, b: [shared], f: () => shared };',
            // thrown values are results too, with their sharing
            'export const callback=()=>42; throw 7;',
            'const shared=[]; throw [shared,shared];',
            'const discarded=null.x; export default 1;',
        ])) {
            agrees({ main: source })
        }
    },
    modules: () => {
        // exports selected from complete export objects, a function
        // exported without running its body, and a missing export
        agrees({
            main: 'import {f,n} from "./dep"; export const callback=f; export const answer=n+1;',
            dep: 'export const n=41; export const f=()=>{throw 7;};',
        })
        agrees({
            main: 'import * as all from "./dep"; import {u} from "./dep"; export default [all, u];',
            dep: 'export const u=undefined; export default 1;',
        })
        const [missing] = agrees({ main: 'import {absent} from "./dep"; export default absent;', dep: 'export const n=1;' })
        assertEq(missing, 'error')
        // a dependency that fails, read or not
        for (const dependency of ['import {unused} from "./dep";', 'import {} from "./dep";']) {
            const [kind] = agrees({ main: `${dependency} export default 1;`, dep: 'export const unused=7; const discarded=null.x;' })
            assertEq(kind, 'error')
        }
    },
    identity: () => {
        // one value reached through two modules is one, and a function
        // capturing it holds it
        const [kind, value] = agrees({
            main: 'import {a,f} from "./left"; import {b,g} from "./right"; export default [a,b,f,g];',
            left: 'import value,{get} from "./dep"; export const a=value; export const f=get;',
            right: 'import value,{get} from "./dep"; export const b=value; export const g=get;',
            dep: 'const shared=[]; export const get=()=>shared; export default shared;',
        })
        assert(kind === 'ok')
        const pair = assertOk(presentRead(['ok', value], 'default'))
        assert(isArray(pair) && pair[0] === '[]')
        const [a, b, f, g] = pair[1]
        assert(a === b && f === g)
        assert(isArray(f) && f[0] === '=>' && f[2][0] === a)
    },
    precomputed: () => {
        // a module is precomputed as it completes, and the values answered
        // are carried to the next: `g` holds the array `f` does
        const [kind, value] = agrees({
            main: 'import {f} from "./a"; import {g,h} from "./b"; export default [f,g,h];',
            a: 'export const f = () => [1, 2];',
            b: 'import {f} from "./a"; export const g = () => f(); export const h = f;',
        })
        assert(kind === 'ok')
        const [, [f, g, h]] = /** @type {readonly [string, readonly (readonly [string, number, readonly unknown[], unknown])[]]} */ (
            assertOk(presentRead(['ok', value], 'default')))
        assertStructurallySame(f, ['=>', 0, [['[]', [1, 2]]], ['frame', 0]])
        assert(f === h)
        assert(g[2][0] === f[2][0])
    },
    json: () => {
        // a document as a root, and one imported
        agrees({ 'input.json': '{"default":[7],"other":8}' }, 'input.json')
        const files = /** @type {const} */ ({ 'data.json': '{"x":[7,null,"s"]}' })
        agrees({ ...files, main: 'import data from "./data.json" with {type:"json"}; export default [data, data.x];' })
        const [named] = agrees({ ...files, main: 'import {x} from "./data.json" with {type:"json"}; export default x;' })
        assertEq(named, 'error')
    },
    refused: () => {
        // a source that does not parse, one the graph has no node for, and
        // one that does not resolve
        assertEq(agrees({ main: 'export default [;' })[0], 'error')
        assertEq(agrees({ main: 'export default 1 == 2;' })[0], 'error')
        assertEq(agrees({ main: 'import a from "./missing"; export default a;' })[0], 'error')
    },
})
