/**
 * @import { Exp } from '../../edag/types.ts'
 * @import { Value, Values } from '../../edag/host/types.ts'
 * @import { Value as FastValue } from '../../js/ast/types.ts'
 * @import { _Linked, Unresolved } from './types.ts'
 * @import { ParseError } from '../parser/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Dir } from '../../effects/node/virtual/types.ts'
 */

import { invoke, memo } from '../../edag/host/memo/module.f.js'
import { vm } from '../../edag/host/amnesia/module.f.js'
import { call } from '../../edag/host/call/module.f.js'
import { read } from '../../edag/host/property/module.f.js'
import { toData } from '../../edag/host/module.f.js'
import { isArray } from '../../types/array/module.f.js'
import { tryModuleStringify } from '../serializer/module.f.js'
import { analysis } from '../../edag/analysis/module.f.js'
import { _defaultExport, _moduleExports, _moduleThrows, _origin, _linking, _owner, resolve, resolveOver, unresolved } from './module.f.js'
import { _programOver } from '../source/module.f.js'
import { pureOk } from '../../effects/module.f.js'
import { parse } from '../transpiler/module.f.js'
import { exp } from '../../edag/module.f.js'
import { validate } from '../../rtti/validate/module.f.js'
import { ok, unwrap } from '../../types/result/module.f.js'
import { virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { fromFast } from '../../edag/from_fast/module.f.js'

/** The default export's computation through the front end and lowering, a parse refusal thrown. @type {(source: string) => Unresolved} */
export const compile = source => {
    const { imports, edag } = unresolved(unwrap(parse('')(source)))
    return { imports, edag: _defaultExport(edag) }
}

/** A file of the virtual file system. @type {(text: string) => readonly Vec[]} */
const file = text => [utf8(text)]

/** The program at `path` linked over a virtual file system, as the linker reports it. @type {(root: Dir) => (path: string) => Result<Exp, ParseError>} */
const linked = root => path => virtualAt(root)(resolve(path))[1]

/** The linked default export (or direct JSON document), refusals thrown. @type {(root: Dir) => (path: string) => Exp} */
const program = root => path => {
    const edag = unwrap(linked(root)(path))
    return path.endsWith('.json') ? edag : _defaultExport(edag)
}

/** The linker's refusal of the program at `path`: its message, and whether it carries a position. @type {(root: Dir) => (path: string) => string} */
const linkRefusal = root => path => {
    const [tag, value] = linked(root)(path)
    assert(tag === 'error', tag)
    return `${value.message} at ${value.metadata === null ? 'no position' : `${value.metadata.line}:${value.metadata.column}`}`
}

/** An EDAG the schema admits, and structurally the one expected. @type {(edag: Exp, expected: Exp) => void} */
export const expectEdag = (edag, expected) => {
    assertEq(validate(exp)(edag)[0], 'ok')
    assertStructurallySame(edag, expected)
}

/**
 * A normalized FAST value lowered with no parse in front of it: what a stress case
 * of the lowering needs, since parsing the same chain is the parser's own
 * proof and costs seconds at the depth this one is about, where the
 * lowering costs milliseconds.
 *
 * @type {(entry: FastValue) => Exp}
 */
export const lowered = entry => fromFast({ statements: [], exit: ['yield', [entry]] })

/** A value region with a required initializer whose value is discarded. @type {(initializer: FastValue) => FastValue} */
const anchoredTwo = initializer => ['block', {
    statements: [['define', 0, initializer, 'required']],
    exit: ['yield', [2]],
}]

/** A normalized zero-argument function answering one. @type {FastValue} */
const returnsOne = ['function', {
    target: { kind: 'function', index: 0 }, parameters: [], rest: null, self: null, captures: [],
    body: { statements: [], exit: ['yield', [1]] },
}]

/** Interpret before choosing an output boundary. @type {(graph: Exp) => Value} */
export const value = graph => unwrap(memo(assertOk(analysis(graph)))({ args: [] }))

/** Ordinary data comparisons erase reflection explicitly. @type {(graph: Exp) => unknown} */
export const execute = graph => assertOk(toData(value(graph)))

/** Call represented functions without manufacturing host wrappers. @type {(fn: Value, args: Values) => Value} */
export const apply = (fn, args) => assertOk(call(fn, args, invoke))

export const proof = {
    namedImports: {
        unresolved: () => {
            const graph = compile('import {x as y} from "./dep"; export default y;')
            expectEdag(graph.edag, ['.', ['.', ['args'], 0], 'x'])
            expectEdag(compile('import {} from "./dep"; export default 1;').edag, [',', [['.', ['args'], 0], 1]])
        },
        execution: () => {
            for (const [source, expected] of /** @type {const} */ ([
                ['import {add as sum} from "./dep"; export const main=()=>sum(20,22);', [20,22]],
                ['import d,{add as sum,default as e} from "./dep"; export const main=()=>sum(d,e);', [7,7]],
                ['import {add} from "./dep"; const f=(...a)=>(...b)=>add(a[0],b[0]); export const main=()=>f(20)(22);', [20,22]],
                ['import {u} from "./dep"; export const main=()=>u;', undefined],
                ['import {} from "./dep"; export const main=()=>3;', 3],
                ['import {default as n} from "./data.json" with {type:"json"}; export const main=()=>n;', 5],
            ])) {
                const root = {
                    main: file(source), dep: file('export const add=(...args)=>args; export const u=undefined; export default 7;'),
                    'data.json': file('5'),
                }
                const graph = unwrap(linked(root)('main'))
                // the module and the source the writer gives it run alike
                const modules = [graph, unresolved(unwrap(parse('')(unwrap(tryModuleStringify(graph))))).edag]
                for (const module of modules) {
                    /** @type {Exp} */
                    const invoked = ['()', ['.', module, 'main'], []]
                    assertStructurallySame(execute(invoked), expected)
                    assertStructurallySame(assertOk(toData(assertOk(vm({ frame: [], args: [] })(invoked)))), expected)
                }
            }
        },
        acceptance: () => {
            const graph = unwrap(linked({
                main: file('import {add as sum} from "./math"; export const main=()=>sum(20,22);'),
                math: file('export const add=(...args)=>args[0]+args[1];'),
            })('main'))
            /** @type {Exp} */
            const invoked = ['()', ['.', graph, 'main'], []]
            assertEq(execute(invoked), 42)
            assertEq(assertOk(toData(assertOk(vm({ frame: [], args: [] })(invoked)))), 42)
            // and its source, the call and the arithmetic written out, runs to
            // the same answer
            /** @type {Exp} */
            const printed = ['()', ['.', unresolved(unwrap(parse('')(unwrap(tryModuleStringify(graph))))).edag, 'main'], []]
            assertEq(execute(printed), 42)
        },
        // an export is selected as its value under the module's computations,
        // with no property read: a name a read refuses is written as source.
        // The object that holds the exports is no computation, and neither
        // is a literal: what stays is the sequence before the object and
        // every other export that is a node
        prototypeNames: () => {
            expectEdag(
                program({ main: file('import {map} from "./dep"; export default map;'), dep: file('const z=[0]; export const map=1; export const two=2;') })('main'),
                [',', [['[]', [0]], 1]])
            // in the order the module evaluates them: the selection where it
            // stands among them, and not repeated where it is the last
            const ordered = /** @type {const} */ ({ main: file('import {map} from "./dep"; export default map;'), dep: file('export const map=[1]; export const two=[2]; export const three=3;') })
            const first = program(ordered)('main')
            expectEdag(first, [',', [['[]', [1]], ['[]', [2]], ['[]', [1]]]])
            const [, [anchor, , selected]] = /** @type {readonly ['', readonly Exp[]]} */ (/** @type {unknown} */ (first))
            assertEq(anchor, selected)
            expectEdag(
                program({ ...ordered, main: file('import {two} from "./dep"; export default two;') })('main'),
                [',', [['[]', [1]], ['[]', [2]]]])
            // a module that computes nothing but the value is the value
            expectEdag(
                program({ main: file('import {map} from "./dep"; export default map;'), dep: file('export const map=[1]; export const two=2;') })('main'),
                ['[]', [1]])
            const graph = unwrap(linked({
                main: file('import {map,entries} from "./dep"; export const main=()=>map(entries);'),
                dep: file('export const map=(...args)=>args[0]+1; export const entries=41;'),
            })('main'))
            /** @type {Exp} */
            const printed = ['()', ['.', unresolved(unwrap(parse('')(unwrap(tryModuleStringify(graph))))).edag, 'main'], []]
            assertEq(execute(printed), 42)
        },
        identity: () => {
            const root = {
                main: file('import d,{x,x as y} from "./dep"; import {a} from "./left"; import {b} from "./right"; export const direct=[d,x,y,a,b]; export const captured=()=>x;'),
                left: file('import {x} from "./dep"; export const a=x;'),
                right: file('import {x as y} from "./dep"; export const b=y;'),
                dep: file('export const x=[]; export default x;'),
            }
            const graph = unwrap(linked(root)('main'))
            const roundTrip = unresolved(unwrap(parse('')(unwrap(tryModuleStringify(graph))))).edag
            for (const module of [graph, roundTrip]) {
                const result = ok(value(module))
                const direct = assertOk(read(result, 'direct'))
                assert(isArray(direct))
                assert(direct.every(value => value === direct[0]))
                assertEq(apply(assertOk(read(result, 'captured')), []), direct[0])
            }
        },
        cycles: () => {
            assertEq(linkRefusal({ main: file('import {a as b} from "./main"; export const a=1;') })('main'), 'circular dependency at no position')
            assertEq(linkRefusal({ main: file('import {} from "./main"; export const a=1;') })('main'), 'circular dependency at no position')
        },
        amnesiaFailure: () => {
            const graph = unwrap(linked({ main: file('import {} from "./dep"; export default 1;'), dep: file('export const a=1; export const bad=null.x;') })('main'))
            assertStructurallySame(assertError(vm({ frame: [], args: [] })(graph)), undefined)
        },
        throw: {
            unusedNamed: () => execute(unwrap(linked({ main: file('import {a} from "./dep"; export default 1;'), dep: file('export const a=1; export const bad=null.x;') })('main'))),
            empty: () => execute(unwrap(linked({ main: file('import {} from "./dep"; export default 1;'), dep: file('const bad=null.x; export const a=1;') })('main'))),
            selected: () => execute(unwrap(linked({ main: file('import {a} from "./dep"; export default a;'), dep: file('export const a=1; export const bad=null.x;') })('main'))),
            captured: () => execute(unwrap(linked({ main: file('import {a} from "./dep"; export const f=()=>a;'), dep: file('export const a=1; export const bad=null.x;') })('main'))),
        },
    },
    namedExports: {
        sharing: () => {
            const source = 'export const z=[]; export const a=z; export default a;'
            const graph = unresolved(unwrap(parse('')(source))).edag
            const result = /** @type {{ a: unknown, z: unknown, default: unknown }} */ (execute(graph))
            assertStructurallySame(Object.keys(result), ['a', 'default', 'z'])
            assert(result.a === result.z && result.a === result.default)
            assertStructurallySame(result.a, [])
            expectEdag(_defaultExport(['{}', []]), ['.', ['{}', []], 'default'])
        },
        imports: () => {
            const root = {
                'main.f.js': file('import a from "./dep.f.js"; import b from "./dep.f.js"; export const a1=a; export default [a,b];'),
                'dep.f.js': file('export const z=[]; export default z;'),
            }
            const result = /** @type {{ a1: unknown, default: readonly unknown[] }} */ (execute(unwrap(linked(root)('main.f.js'))))
            assert(result.a1 === result.default[0] && result.default[0] === result.default[1])
            const missing = { 'main.f.js': file('import a from "./dep.f.js"; export default 1;'), 'dep.f.js': file('export const a=1;') }
            assertEq(linkRefusal(missing)('main.f.js'), 'module has no default export at no position')
            const defined = { ...missing, 'dep.f.js': file('export const a=1; export default undefined;') }
            assertStructurallySame(execute(unwrap(linked(defined)('main.f.js'))), { default: 1 })
        },
        importedFunction: () => {
            const root = {
                'main.f.js': file('import f from "./dep.f.js"; export default f(5);'),
                'dep.f.js': file('export const a=1; export default (...args)=>args;'),
            }
            const graph = program(root)('main.f.js')
            assert(graph instanceof Array && graph[0] === '()')
            assertStructurallySame(execute(graph), [5])
        },
        dependencyOrder: () => {
            const graph = unresolved(unwrap(parse('')('export const z=[]; export const a=[z];'))).edag
            const result = /** @type {{ a: readonly unknown[], z: unknown }} */ (execute(graph))
            assertStructurallySame(Object.keys(result), ['a', 'z'])
            assert(result.a[0] === result.z)
        },
        throw: {
            unselectedInitializer: () => execute(program({
                'main.f.js': file('import x from "./dep.f.js"; export default x;'),
                'dep.f.js': file('export const bad=null.x; export default 7;'),
            })('main.f.js')),
        },
    },
    moduleResult: {
        default: () => {
            expectEdag(unresolved(unwrap(parse('')('export default 7;'))).edag,
                ['{}', [[':', 'default', 7]]])
            expectEdag(unresolved(unwrap(parse('')('export default { a: 5 };'))).edag,
                ['{}', [[':', 'default', ['{}', [[':', 'a', 5]]]]]])
            expectEdag(unresolved(unwrap(parse('')('export default undefined;'))).edag,
                ['{}', [[':', 'default', ['undefined']]]])
        },
        imports: () => {
            expectEdag(unresolved(unwrap(parse('')('import x from "./dep.f.js"; export default x;'))).edag,
                ['{}', [[':', 'default', ['.', ['.', ['args'], 0], 'default']]]])
            const root = {
                'main.f.js': file('import x from "./middle.f.js"; export default x;'),
                'middle.f.js': file('import x from "./dep.json" with { type: "json" }; export default x;'),
                'dep.json': file('{"default":7}'),
            }
            expectEdag(unwrap(linked(root)('main.f.js')),
                ['{}', [[':', 'default', ['{}', [[':', 'default', 7]]]]]])
        },
        functionReturn: () => {
            expectEdag(unresolved(unwrap(parse('')('export default () => { return 7; };'))).edag,
                ['{}', [[':', 'default', ['=>', 0, [], 7]]]])
            const root = {
                'main.f.js': file('import f from "./dep.f.js"; export default f();'),
                'dep.f.js': file('export default () => 7;'),
            }
            expectEdag(unwrap(linked(root)('main.f.js')),
                ['{}', [[':', 'default', ['()', ['=>', 0, [], 7], []]]]])
        },
        repeatedAnchoredImport: () => {
            const root = {
                'main.f.js': file('import a from "./dep.f.js"; import b from "./dep.f.js"; export default [a,b];'),
                'dep.f.js': file('const unused = []; export default [7];'),
            }
            const edag = program(root)('main.f.js')
            assert(edag instanceof Array && edag[0] === '[]')
            assert(edag[1][0] === edag[1][1])
            const imported = edag[1][0]
            assert(imported instanceof Array && imported[0] === ',')
            expectEdag(imported, [',', [['[]', []], ['[]', [7]]]])
        },
        throw: {
            // Malformed internal module boundaries remain compiler errors.
            leaf: () => _defaultExport(7),
            array: () => _defaultExport(['[]', []]),
            spread: () => _defaultExport(['{}', [['...', 7]]]),
            emptyScope: () => _defaultExport([',', []]),
        },
    },
    // The issue's own example: one shared `const` is one node, reached from
    // two members, and the import is a property of the arguments.
    example: () => {
        const { imports, edag } = compile('import a from "./a.f.js"; const x = [a, 1]; export default { x: x, y: x };')
        assertStructurallySame(imports, [{ specifier: './a.f.js', json: false, name: 'default' }])
        expectEdag(edag, ['{}', [[':', 'x', ['[]', [['.', ['.', ['args'], 0], 'default'], 1]]], [':', 'y', ['[]', [['.', ['.', ['args'], 0], 'default'], 1]]]]])
        assert(edag instanceof Array && edag[0] === '{}', edag)
        const [x, y] = edag[1]
        assert(x instanceof Array && y instanceof Array && x[2] === y[2], edag)
    },
    leaves: {
        primitives: () => {
            const { imports, edag } = compile('export default [1, -0, 2n, "s", true, null, NaN, -Infinity];')
            assertStructurallySame(imports, [])
            // a written sign is the prefix operator, and the lowering folds
            // it over a numeric literal: negating one is exact arithmetic,
            // so the graph holds the number and every reader sees the leaf
            // it saw before there was an operator
            expectEdag(edag, ['[]', [1, -0, 2n, 's', true, null, NaN, -Infinity]])
        },
        // a bare `undefined` is a missing tuple position in an EDAG, so it is
        // the tagged node, at the root and inside a container alike
        undefined: () => {
            expectEdag(compile('export default undefined;').edag, ['undefined'])
            expectEdag(compile('export default { a: undefined };').edag, ['{}', [[':', 'a', ['undefined']]]])
        },
        // one node per occurrence, never one node in two places: a node
        // belongs to a scope, so a shared one inside a function and outside
        // it is no EDAG, and the analysis refuses such a graph rather than
        // answer for it. This is what the structural comparison above cannot
        // see, and what a module as ordinary as
        // `[undefined, (...a) => undefined]` produced while `undefined` was
        // one constant — see
        // `fjs/edag/todo/scope-and-identity-free-nodes.md`.
        undefinedPerOccurrence: () => {
            const edag = compile('export default [undefined, (...a) => undefined];').edag
            expectEdag(edag, ['[]', [['undefined'], ['=>', 0, [], ['undefined']]]])
            const [, items] = /** @type {readonly ['[]', readonly Exp[]]} */ (edag)
            const [outside, lambda] = items
            assert(outside !== /** @type {readonly ['=>', number, readonly Exp[], Exp]} */(lambda)[3], 'one node in two scopes')
            // and two in one scope are two nodes as well, which the analysis
            // merges rather than the linker
            const flat = compile('export default [undefined, undefined];').edag
            const [, pair] = /** @type {readonly ['[]', readonly Exp[]]} */ (flat)
            assert(pair[0] !== pair[1], 'one node twice in one scope')
        },
    },
    // an object's members as written: a repeated key twice, an integer-like
    // key where it stands, which is what the constructor takes
    members: () => {
        expectEdag(compile('export default { b: 1, "1": 2, b: 3 };').edag, ['{}', [[':', 'b', 1], [':', '1', 2], [':', 'b', 3]]])
        expectEdag(compile('export default { ["__proto__"]: 1 };').edag, ['{}', [[':', '__proto__', 1]]])
    },
    // a `const` reached along a chain of `const`s is reached, and its node
    // is the one the chain ends at
    chain: () => {
        const { edag } = compile('const a = []; const b = [a]; const c = { b: b }; export default [c, a];')
        expectEdag(edag, ['[]', [['{}', [[':', 'b', ['[]', [['[]', []]]]]]], ['[]', []]]])
        assert(edag instanceof Array && edag[0] === '[]', edag)
        const [c, a] = edag[1]
        assert(c instanceof Array && c[0] === '{}', c)
        const b = c[1][0]
        assert(b instanceof Array && b[0] === ':' && b[2] instanceof Array && b[2][0] === '[]', b)
        assert(b[2][1][0] === a, edag)
    },
    // a property access is the EDAG's own form, its key the constant written
    access: () => {
        expectEdag(compile('const a = { b: [1] }; export default a.b;').edag, ['.', ['{}', [[':', 'b', ['[]', [1]]]]], 'b'])
        expectEdag(compile('const a = [[1]]; export default a[0][0];').edag, ['.', ['.', ['[]', [['[]', [1]]]], 0], 0])
        expectEdag(compile('import m from "./m.f.js"; export default m["x"].y;').edag, ['.', ['.', ['.', ['.', ['args'], 0], 'default'], 'x'], 'y'])
        expectEdag(compile('export default [[1].length, { a: 2 }.a, "s"[0], null.x];').edag, ['[]', [['.', ['[]', [1]], 'length'], ['.', ['{}', [[':', 'a', 2]]], 'a'], ['.', 's', 0], ['.', null, 'x']]])
        const root = { 'a.f.js': file('import m from "./m.f.js"; export default m.x;'), 'm.f.js': file('export default { x: 1 };') }
        expectEdag(program(root)('a.f.js'), ['.', ['{}', [[':', 'x', 1]]], 'x'])
    },
    // Linking uses the same URL-path resolution as transpilation: an escaped
    // spelling resolves to dep.f.js, not to a literal %64ep.f.js sibling.
    percentEscapedImport: () => {
        const root = {
            'main.f.js': file('import value from "./%64ep.f.js"; export default value;'),
            'dep.f.js': file('export default 1;'),
            '%64ep.f.js': file('export default 2;'),
        }
        expectEdag(program(root)('main.f.js'), 1)
    },
    // imports take their positions from the source, and one import is one
    // parameter node however many references reach it
    parameters: () => {
        const { imports, edag } = compile('import a from "./a.f.js"; import b from "./b.f.js"; export default [b, a, b];')
        assertStructurallySame(imports, [{ specifier: './a.f.js', json: false, name: 'default' }, { specifier: './b.f.js', json: false, name: 'default' }])
        // Establish the first import before the result reads the second one.
        expectEdag(edag, [',', [['.', ['.', ['args'], 0], 'default'], ['[]', [['.', ['.', ['args'], 1], 'default'], ['.', ['.', ['args'], 0], 'default'], ['.', ['.', ['args'], 1], 'default']]]]])
        assert(edag instanceof Array && edag[0] === ',', edag)
        const [first, result] = edag[1]
        assert(result instanceof Array && result[0] === '[]', result)
        assertEq(first, result[1][1])
        assertEq(result[1][0], result[1][2])
    },
    // A member a later duplicate shadows is in the graph — the constructor
    // applies every member written — so a reference in it is reached, and
    // the module compiles where its value alone would say the `const` is
    // dropped; the sharing decision, which reads the value, says otherwise
    // of the same source, and both are right about their own question.
    shadowed: () => {
        expectEdag(compile('const s = [1]; export default { a: s, a: 1 };').edag, ['{}', [[':', 'a', ['[]', [1]]], [':', 'a', 1]]])
        expectEdag(compile('import a from "./a.f.js"; export default { x: a, x: 0 };').edag, ['{}', [[':', 'x', ['.', ['.', ['args'], 0], 'default']], [':', 'x', 0]]])
    },
    // What the export does not reach is anchored, not dropped: `transpile`
    // reads every import and `run` evaluates every `const`, so a compile
    // that fails on a broken unused import must not succeed here. The comma
    // operation holds the roots of the unreached part before the export,
    // and takes the export's value.
    anchored: {
        import: () => {
            expectEdag(compile('import a from "./a.f.js"; export default 1;').edag, [',', [['.', ['.', ['args'], 0], 'default'], 1]])
            expectEdag(compile('import a from "./a.f.js"; import b from "./b.f.js"; export default [b];').edag, [',', [['.', ['.', ['args'], 0], 'default'], ['[]', [['.', ['.', ['args'], 1], 'default']]]]])
        },
        const: () => {
            expectEdag(compile('const a = []; export default 1;').edag, [',', [['[]', []], 1]])
            expectEdag(compile('const n = null; const check = n.x; export default 1;').edag, [',', [['.', null, 'x'], 1]])
            // a reached `const` stays one node, inside the anchor and the export
            const edag = compile('const a = []; const b = [a, a]; export default [a];').edag
            expectEdag(edag, [',', [['[]', [['[]', []], ['[]', []]]], ['[]', [['[]', []]]]]])
            assert(edag instanceof Array && edag[0] === ',', edag)
            const [b, exported] = edag[1]
            assert(b instanceof Array && exported instanceof Array && b[0] === '[]' && exported[0] === '[]', edag)
            assert(b[1][0] === b[1][1] && b[1][0] === exported[1][0], edag)
        },
        // only the roots are operands: an unreached `const` another one
        // reaches, and an import reached only through one, are anchored
        // through it — an operand a sibling reaches is a redundant anchor
        roots: () => {
            expectEdag(compile('const a = []; const b = [a]; export default 1;').edag, [',', [['[]', [['[]', []]]], 1]])
            expectEdag(compile('import a from "./a.f.js"; const b = [a]; export default 1;').edag, [',', [['[]', [['.', ['.', ['args'], 0], 'default']]], 1]])
        },
        // an alias is the node it names, so it anchors nothing: `b` is `a`'s
        // node, in the export or below another anchor
        alias: () => {
            expectEdag(compile('const a = []; const b = a; export default a;').edag, ['[]', []])
            expectEdag(compile('const a = []; const b = a; const c = [a]; export default 1;').edag, [',', [['[]', [['[]', []]]], 1]])
            expectEdag(compile('const a = []; const b = a; export default 1;').edag, [',', [['[]', []], 1]])
            expectEdag(compile('import a from "./a.f.js"; const b = a; export default 1;').edag, [',', [['.', ['.', ['args'], 0], 'default'], 1]])
        },
        // source order: the imports, then the entries, then the export
        order: () => {
            expectEdag(compile('import a from "./a.f.js"; const b = 1; const c = 2; export default 3;').edag, [',', [['.', ['.', ['args'], 0], 'default'], 1, 2, 3]])
        },
        // a module the export reaches entirely has no comma at all
        none: () => {
            expectEdag(compile('const a = []; export default [a];').edag, ['[]', [['[]', []]]])
            // a literal read by an access is constructed whole, so what it
            // holds is reached whatever the key selects
            expectEdag(compile('const a = []; export default [a, 0][1];').edag, ['.', ['[]', [['[]', []], 0]], 1])
        },
    },
    // A function that captures nothing is `['=>', length, [], body]`, the body a
    // scope of its own, in which the arguments are one node however many
    // references reach them and no module node stands — so two such
    // functions share nothing, and a function `const` is one node like any
    // other.
    func: () => {
        expectEdag(compile('export default (...a) => a;').edag, ['=>', 0, [], ['rest']])
        const shared = compile('export default (...a) => [a, a[0]];').edag
        expectEdag(shared, ['=>', 0, [], ['[]', [['rest'], ['.', ['rest'], 0]]]])
        assert(shared instanceof Array && shared[0] === '=>', shared)
        const body = shared[3]
        assert(body instanceof Array && body[0] === '[]', shared)
        const [first, second] = body[1]
        assert(second instanceof Array && second[0] === '.' && second[1] === first, shared)
        const both = compile('const f = (...a) => 1; export default [f, f];').edag
        expectEdag(both, ['[]', [['=>', 0, [], 1], ['=>', 0, [], 1]]])
        assert(both instanceof Array && both[0] === '[]' && both[1][0] === both[1][1], both)
        expectEdag(compile('export default [(...a) => a, (...a) => a];').edag, ['[]', [['=>', 0, [], ['rest']], ['=>', 0, [], ['rest']]]])
        // an unreached function is anchored as any entry is, and takes no
        // anchor from an import beside it: the sweep reads it as a leaf
        expectEdag(compile('const f = (...a) => 1; export default 2;').edag, [',', [['=>', 0, [], 1], 2]])
        expectEdag(compile('import y from "./y.f.js"; const f = (...a) => 0; export default 1;').edag, [',', [['.', ['.', ['args'], 0], 'default'], ['=>', 0, [], 0], 1]])
        // linked beside an import: the body's arguments are not rewritten
        expectEdag(program({ 'a.f.js': file('import y from "./y.f.js"; export default [y, (...x) => x];'), 'y.f.js': file('export default 1;') })('a.f.js'), ['[]', [1, ['=>', 0, [], ['rest']]]])
        // a block body is the same function as the expression body it
        // returns, so the two spell one graph — and an object literal, which
        // the expression body cannot spell bare, reaches the lowering
        // through either it or a group
        expectEdag(compile('export default (...a) => { return a; };').edag, ['=>', 0, [], ['rest']])
        expectEdag(compile('export default (...a) => { return [a, a[0]]; };').edag, ['=>', 0, [], ['[]', [['rest'], ['.', ['rest'], 0]]]])
        expectEdag(compile('export default (...a) => { return { x: a }; };').edag, ['=>', 0, [], ['{}', [[':', 'x', ['rest']]]]])
        expectEdag(compile('export default (...a) => { return (...b) => { return b; }; };').edag, ['=>', 0, [], ['=>', 0, [], ['rest']]])
    },
    // A function that captures is `['=>', length, slots, body]`: each slot
    // the enclosing scope's own node for a captured value — one per node,
    // in the order the body first names them — and each read of it in the
    // body `['frame', i]`, one node per slot. A primitive is no slot:
    // it is written into the body, as any read of a `const` holding one is.
    captures: () => {
        const own = compile('const c = [1]; export default [c, (...a) => c];').edag
        expectEdag(own, ['[]', [['[]', [1]], ['=>', 0, [['[]', [1]]], ['frame', 0]]]])
        // the frame's element is the module's node, not a copy of it
        assert(own instanceof Array && own[0] === '[]', own)
        const [c, f] = own[1]
        assert(f instanceof Array && f[0] === '=>' && f[2] instanceof Array && f[2][0] === c, own)
        // a captured `const` is reached through the function, not anchored
        expectEdag(compile('const c = [1]; export default (...a) => c;').edag, ['=>', 0, [['[]', [1]]], ['frame', 0]])
        // a primitive is written in, and a function left with no slot has
        // no frame
        expectEdag(compile('const c = 1; export default (...a) => [c, a];').edag, ['=>', 0, [], ['[]', [1, ['rest']]]])
        expectEdag(compile('const n = 1; const c = [1]; export default (...a) => [n, c];').edag, ['=>', 0, [['[]', [1]]], ['[]', [1, ['frame', 0]]]])
        // an import is its parameter before linking, and its node after —
        // a primitive one written in
        expectEdag(compile('import y from "./y.f.js"; export default (...a) => y;').edag, ['=>', 0, [['.', ['.', ['args'], 0], 'default']], ['frame', 0]])
        expectEdag(program({ 'a.f.js': file('import y from "./y.f.js"; export default (...a) => y;'), 'y.f.js': file('export default 1;') })('a.f.js'), ['=>', 0, [], 1])
        expectEdag(program({ 'a.f.js': file('import y from "./y.f.js"; export default (...a) => y;'), 'y.f.js': file('export default [1];') })('a.f.js'), ['=>', 0, [['[]', [1]]], ['frame', 0]])
        // an alias and its target are one node, so one slot, read by one node
        const alias = compile('const c = [1]; const d = c; export default (...a) => [d, c];').edag
        expectEdag(alias, ['=>', 0, [['[]', [1]]], ['[]', [['frame', 0], ['frame', 0]]]])
        assert(alias instanceof Array && alias[0] === '=>' && alias[3] instanceof Array && alias[3][0] === '[]' && alias[3][1][0] === alias[3][1][1], alias)
        // and so are a parameter, or the function itself, and a `const`
        // alias of it: two reads of one binding, one value
        expectEdag(compile('export default (a) => { const b = a; return () => [a, b]; };').edag, ['=>', 1, [], ['=>', 0, [['arg', 0]], ['[]', [['frame', 0], ['frame', 0]]]]])
        expectEdag(compile('const f = (n) => { const g = f; return () => [f, g]; }; export default f;').edag, ['=>', 1, [], ['=>', 0, [['self']], ['[]', [['frame', 0], ['frame', 0]]]]])
        // where one read spelled twice is two nodes, so two slots: sharing
        // is node identity, as the writers and the executors see it
        const twins = compile('const o = [1]; const x = o[0]; const y = o[0]; export default (...a) => [x, y];').edag
        expectEdag(twins, ['=>', 0, [['.', ['[]', [1]], 0], ['.', ['[]', [1]], 0]], ['[]', [['frame', 0], ['frame', 1]]]])
        assert(twins instanceof Array && twins[0] === '=>' && twins[2][0] !== twins[2][1], twins)
        // a nested function captures through its parent: the middle
        // function's frame holds the outer arguments, the innermost's a
        // read of the middle frame and the middle arguments
        expectEdag(
            compile('export default (...a) => (...b) => (...c) => [a, b, a];').edag,
            ['=>', 0, [], ['=>', 0, [['rest']], ['=>', 0, [['frame', 0], ['rest']], ['[]', [['frame', 0], ['frame', 1], ['frame', 0]]]]]])
        expectEdag(
            compile('export default (...a) => (...b) => a[0] + b[0];').edag,
            ['=>', 0, [], ['=>', 0, [['rest']], ['+', ['.', ['frame', 0], 0], ['.', ['rest'], 0]]]])
        // a body `const` captured by a function in the body
        expectEdag(
            compile('export default (...a) => { const x = [a]; return (...b) => x; };').edag,
            ['=>', 0, [], ['=>', 0, [['[]', [['rest']]]], ['frame', 0]]])
        // a function `const` called from another function
        expectEdag(
            compile('const f = (...a) => a; export default (...b) => f(b);').edag,
            ['=>', 0, [['=>', 0, [], ['rest']]], ['()', ['frame', 0], [['rest']]]])
    },
    // Source blocks and returns survive parsing, but lowering still gives
    // equivalent bodies the same EDAG, including nested block functions.
    explicitReturns: () => {
        for (const [expression, block] of [
            ['() => 7', '() => { return 7; }'],
            ['() => () => 7', '() => { return () => { return 7; }; }'],
            ['(...a) => [a, a[0]]', '(...a) => { return [a, a[0]]; }'],
        ]) {
            const expected = compile(`export default ${expression};`).edag
            expectEdag(compile(`export default ${block};`).edag, expected)
        }
    },
    // A call takes the EDAG's two forms, and the callee picks which. A
    // property access as the callee is a method call — `a.b(c)` passes `a`
    // as the receiver, so the access owns the call and the two are one node
    // — and any other callee is the plain call, whose second operand is the
    // arguments spread: `exp0(...exp1)`.
    //
    // The plain call over an access is the *detached* receiver,
    // `(0, a.b)(c)` — parentheses alone keep it, which
    // `chainsJs.receiver` in `fjs/edag/proof.f.js` pins against JavaScript
    // — so the comma operator is what writes one.
    call: () => {
        expectEdag(compile('const f = (...a) => 1; export default f();').edag, ['()', ['=>', 0, [], 1], []])
        expectEdag(compile('const f = (...a) => 1; export default f(1, 2);').edag, ['()', ['=>', 0, [], 1], [1, 2]])
        expectEdag(compile('const o = { b: 1 }; export default o.b(3);').edag, ['.', ['{}', [[':', 'b', 1]]], 'b', ['|()', [3]]])
        expectEdag(compile('const a = [1]; export default a[0](2);').edag, ['.', ['[]', [1]], 0, ['|()', [2]]])
        // a call upon a call: what a step applies to is everything before it
        expectEdag(compile('const f = (...a) => 1; export default f(1)(2);').edag, ['()', ['()', ['=>', 0, [], 1], [1]], [2]])
        // the arguments of a body's call name that body's arguments
        expectEdag(compile('export default (...a) => a[0](a);').edag, ['=>', 0, [], ['.', ['rest'], 0, ['|()', [['rest']]]]])
        // A call mints identity, so two calls are two nodes and a `const`
        // is one — which is the whole reason a body may name one.
        const twice = compile('const f = (...a) => 1; export default [f(1), f(1)];').edag
        assert(twice instanceof Array && twice[0] === '[]', twice)
        assert(twice[1][0] !== twice[1][1], twice)
        const once = compile('const f = (...a) => 1; const x = f(1); export default [x, x];').edag
        assert(once instanceof Array && once[0] === '[]', once)
        assert(once[1][0] === once[1][1], once)
        // the callee is one node however many calls reach it
        assert(twice[1][0] instanceof Array && twice[1][1] instanceof Array, twice)
        assert(twice[1][0][1] === twice[1][1][1], twice)
        // grouping the access changes nothing: parentheses keep the
        // property reference, so this is the method call above, node for
        // node, and not the detached `(0, o.b)(3)`, which the comma
        // operator spells: the plain call over the access
        expectEdag(compile('const o = { b: 1 }; export default (o.b)(3);').edag, ['.', ['{}', [[':', 'b', 1]]], 'b', ['|()', [3]]])
        expectEdag(compile('const o = { b: 1 }; export default (0, o.b)(3);').edag, ['()', ['.', ['{}', [[':', 'b', 1]]], 'b'], [3]])
    },
    // A call of a parameterless function written at the call, with no
    // arguments, is its body where the call stands: the idiom for a
    // `const` inside an expression. Nothing observes the function, so the
    // graph holds none — `(() => [1, 2])()` is the array — and a body
    // `const` is a shared node of the enclosing scope, its slot reads the
    // enclosing nodes themselves.
    inlined: {
        body: () => {
            expectEdag(compile('export default (() => [1, 2])();').edag, ['[]', [1, 2]])
            expectEdag(compile('export default (() => { return 1; })();').edag, 1)
            const shared = compile('export default (...a) => a[0] ? (() => { const x = [1]; return [x, x]; })() : 4;').edag
            expectEdag(shared, ['=>', 0, [], ['?:', ['.', ['rest'], 0], ['[]', [['[]', [1]], ['[]', [1]]]], 4]])
            const arm = /** @type {readonly any[]} */ (/** @type {readonly any[]} */ (shared)[3])[2]
            assert(arm[1][0] === arm[1][1], shared)
            assertStructurallySame(execute(compile('export default (() => { const x = [1]; return [x, x]; })();').edag), [[1], [1]])
        },
        // a slot read is the enclosing scope's node: the capture itself,
        // shared with the scope, and a primitive written in place
        captures: () => {
            const captured = compile('const c = [1]; export default [c, (() => c)()];').edag
            expectEdag(captured, ['[]', [['[]', [1]], ['[]', [1]]]])
            assert(/** @type {readonly any[]} */ (captured)[1][0] === /** @type {readonly any[]} */ (captured)[1][1], captured)
            expectEdag(compile('const c = 1; export default (() => [c])();').edag, ['[]', [1]])
            expectEdag(compile('export default (...a) => (() => a)();').edag, ['=>', 0, [], ['rest']])
            expectEdag(compile('export default (...a) => (() => a[0])();').edag, ['=>', 0, [], ['.', ['rest'], 0]])
            expectEdag(compile('export default (x) => (() => x)();').edag, ['=>', 1, [], ['arg', 0]])
            // a nested function captures the enclosing node directly, with
            // no frame of the inlined body in between
            expectEdag(compile('const c = [1]; export default (() => (...a) => c)();').edag, ['=>', 0, [['[]', [1]]], ['frame', 0]])
            // and an inlined call inside a body reads that body's frame
            expectEdag(compile('const c = [1]; export default (...a) => (() => [c, c])();').edag, ['=>', 0, [['[]', [1]]], ['[]', [['frame', 0], ['frame', 0]]]])
            // an unused alias of a capture is the capture and anchors
            // nothing — where an anchor would float the enclosing node out
            // as its own anchor
            expectEdag(compile('const c = [1]; export default (...a) => [(() => { const y = c; return 1; })(), c];').edag, ['=>', 0, [['[]', [1]]], ['[]', [1, ['frame', 0]]]])
            // a capture the body names only through an unused alias is no
            // slot: the frame holds what the body reads, in the body or in
            // a call inlined into it, and the enclosing `const` is anchored
            // as one nothing reaches
            expectEdag(compile('const c = [1]; export default (...a) => (() => { const x = c; return 1; })();').edag, [',', [['[]', [1]], ['=>', 0, [], 1]]])
            expectEdag(compile('const c = [1]; export default (...a) => { const x = c; return 1; };').edag, [',', [['[]', [1]], ['=>', 0, [], 1]]])
            expectEdag(compile('const c = [1]; const d = [2]; export default (...a) => { const x = c; return d; };').edag, [',', [['[]', [1]], ['=>', 0, [['[]', [2]]], ['frame', 0]]]])
            expectEdag(compile('const c = [1]; export default (...a) => { const x = c; return [x, c]; };').edag, ['=>', 0, [['[]', [1]]], ['[]', [['frame', 0], ['frame', 0]]]])
            // an unused alias of the function itself is the function and
            // anchors nothing, as an alias of a capture does: the `self` is
            // a name, and a name is no anchor
            expectEdag(compile('const f = () => { const g = f; return 1; }; export default f;').edag, ['=>', 0, [], 1])
            expectEdag(compile('const f = () => { const g = f; return g(); }; export default f;').edag, ['=>', 0, [], ['()', ['self'], []]])
        },
        // What the body anchors — the `const`s its value does not reach —
        // floats to the nearest block root only when it crosses no earlier
        // eager work. Otherwise it stays in the operand's comma. A lazy
        // operand retains its selected block root.
        anchors: () => {
            /** @type {Exp} */
            const x = ['.', null, 'x']
            expectEdag(compile('export default (() => { const x = null.x; return 1; })();').edag, [',', [x, 1]])
            expectEdag(compile('export default [(() => { const x = null.x; return 1; })()];').edag, [',', [x, ['[]', [1]]]])
            expectEdag(compile('export default { a: (() => { const x = null.x; return 1; })() }.a;').edag, [',', [x, ['.', ['{}', [[':', 'a', 1]]], 'a']]])
            expectEdag(compile('export default -(() => { const x = null.x; return 1; })();').edag, [',', [x, -1]])
            expectEdag(compile('export default ~(() => { const x = null.x; return 1; })();').edag, [',', [x, ['~', 1]]])
            expectEdag(compile('export default 1 + (() => { const x = null.x; return 2; })();').edag, [',', [x, ['+', 1, 2]]])
            expectEdag(compile('export default (() => { const x = null.x; return 1; })() && 2;').edag, [',', [x, ['&&', 1, 2]]])
            expectEdag(compile('export default (() => { const x = null.x; return 1; })() ? 2 : 3;').edag, [',', [x, ['?:', 1, 2, 3]]])
            expectEdag(compile('const f = (...a) => 1; export default f((() => { const x = null.x; return 2; })());').edag, [',', [x, ['()', ['=>', 0, [], 1], [2]]]])
            // Member lookup precedes the argument's required initializer.
            expectEdag(compile('const o = { b: 1 }; export default o.b((() => { const x = null.x; return 2; })());').edag, ['.', ['{}', [[':', 'b', 1]]], 'b', ['|()', [[',', [x, 2]]]]])
            // a lazy operand is a block root: the anchor stays under it
            expectEdag(compile('export default 1 && (() => { const x = null.x; return 2; })();').edag, ['&&', 1, [',', [x, 2]]])
            expectEdag(compile('export default 1 || (() => { const x = null.x; return 2; })();').edag, ['||', 1, [',', [x, 2]]])
            expectEdag(compile('export default 1 ?? (() => { const x = null.x; return 2; })();').edag, ['??', 1, [',', [x, 2]]])
            expectEdag(compile('export default 1 ? (() => { const x = null.x; return 2; })() : 3;').edag, ['?:', 1, [',', [x, 2]], 3])
            expectEdag(compile('export default 1 ? 2 : (() => { const x = null.x; return 3; })();').edag, ['?:', 1, 2, [',', [x, 3]]])
            // and one nested in an eager position under the lazy operand
            // floats to the operand, not past it
            expectEdag(compile('export default 1 && [(() => { const x = null.x; return 2; })()];').edag, ['&&', 1, [',', [x, ['[]', [2]]]]])
            // the anchors of an entry come before the entry, and an
            // anchored entry keeps its own anchors before it too; the
            // module's unbound imports come first of all
            expectEdag(compile('const a = [(() => { const x = null.x; return 1; })()]; export default a;').edag, [',', [x, ['[]', [1]]]])
            expectEdag(compile('const a = [(() => { const x = null.x; return 1; })()]; export default 2;').edag, [',', [x, ['[]', [1]], 2]])
            expectEdag(compile('const a = (() => { const x = null.x; return [1]; })(); const b = (() => { const y = null.y; return [2]; })(); export default [b, a];').edag,
                [',', [x, ['.', null, 'y'], ['[]', [['[]', [2]], ['[]', [1]]]]]])
            expectEdag(compile('import m from "./m.f.js"; export default (() => { const x = null.x; return 1; })();').edag, [',', [['.', ['.', ['args'], 0], 'default'], x, 1]])
            // a body's own anchors float through the bodies it is inlined
            // into, and stop at its function
            expectEdag(compile('export default (() => (() => { const x = null.x; return 1; })())();').edag, [',', [x, 1]])
            expectEdag(compile('export default (...a) => (() => { const x = null.x; return 1; })();').edag, ['=>', 0, [], [',', [x, 1]]])
            // a body `const` its own lazy positions alone reach is anchored
            // by the body's rule, so it stands eagerly under the block root
            const shared = compile('export default (...a) => a[0] ? (() => { const x = [1]; return [a[1] && x, a[2] && x]; })() : 4;').edag
            expectEdag(shared, ['=>', 0, [], ['?:', ['.', ['rest'], 0], [',', [['[]', [1]], ['[]', [['&&', ['.', ['rest'], 1], ['[]', [1]]], ['&&', ['.', ['rest'], 2], ['[]', [1]]]]]]], 4]])
            // the executor: what floats is established where the call was,
            // once, and a lazy operand's anchor only when the operand is
            assertStructurallySame(execute(compile('export default [(() => { const x = [1]; return 2; })()];').edag), [2])
            assertStructurallySame(execute(compile('export default 0 && (() => { const x = null.x; return 2; })();').edag), 0)
            assertStructurallySame(execute(compile('export default 1 && (() => { const x = [1]; return 2; })();').edag), 2)
        },
        // every other call stays a call
        stays: () => {
            expectEdag(compile('export default (() => 1)(2);').edag, ['()', ['=>', 0, [], 1], [2]])
            expectEdag(compile('export default ((x) => x)();').edag, ['()', ['=>', 1, [], ['arg', 0]], []])
            expectEdag(compile('export default ((...a) => a)();').edag, ['()', ['=>', 0, [], ['rest']], []])
            expectEdag(compile('const f = () => 1; export default f();').edag, ['()', ['=>', 0, [], 1], []])
        },
    },
    // A group lowers to the node of the value it holds and adds none of its
    // own: `(x)` *is* `x`, so the graph and its sharing are the ones the
    // parentheses are not in.
    // Normalized chain continuations preserve their receivers and regions.
    // A value block's required roots remain at the argument position when
    // the step is guarded; ordinary eager operands can float those roots.
    chains: () => {
        const inlined = anchoredTwo(['array', [1]])
        expectEdag(lowered(['?.', 1, 'b']), ['?.', 1, 'b'])
        expectEdag(lowered(['?.', 1, 'b', ['|.', 'c']]), ['?.', 1, 'b', ['|.', 'c']])
        expectEdag(lowered(['?.', 1, 'b', ['|.', 'c', ['|()', [inlined]]]]), ['?.', 1, 'b', ['|.', 'c', ['|()', [[',', [['[]', [1]], 2]]]]]])
        expectEdag(lowered(['?.', 1, 'b', ['|?.()', [['...', inlined]], ['|.', 'c', ['|!()', [3]]]]]), ['?.', 1, 'b', ['|?.()', [['...', [',', [['[]', [1]], 2]]]], ['|.', 'c', ['|!()', [3]]]]])
        expectEdag(lowered(['?.()', 1, [inlined, 3]]), ['?.()', 1, [[',', [['[]', [1]], 2]], 3]])
        expectEdag(lowered(['?.()', 1, [], ['|.', 'c']]), ['?.()', 1, [], ['|.', 'c']])
        expectEdag(lowered(['.', 1, 'b', ['|?.()', [inlined]]]), ['.', 1, 'b', ['|?.()', [[',', [['[]', [1]], 2]]]]])

        // a call over an access carrying a guarded call is the plain call,
        // not the method call: the region's own call spent the receiver
        expectEdag(lowered(['()', ['.', 1, 'b', ['|?.()', []]], [2]]), ['()', ['.', 1, 'b', ['|?.()', []]], [2]])
        expectEdag(lowered(['.', 1, 'b', ['|()', [2]]]), ['.', 1, 'b', ['|()', [2]]])
    },
    group: () => {
        expectEdag(compile('export default (1);').edag, 1)
        expectEdag(compile('export default (([1]));').edag, ['[]', [1]])
        expectEdag(compile('export default ([1, 2]).length;').edag, ['.', ['[]', [1, 2]], 'length'])
        expectEdag(compile('export default (...a) => ({ x: a });').edag, ['=>', 0, [], ['{}', [[':', 'x', ['rest']]]]])
        // a `const` reached through a group is the node it is reached
        // without one: one node, two references
        const shared = compile('const a = [1]; export default [(a), a];').edag
        expectEdag(shared, ['[]', [['[]', [1]], ['[]', [1]]]])
        assert(shared instanceof Array && shared[0] === '[]', shared)
        assert(shared[1][0] === shared[1][1], shared)
        // a group is a `-`'s operand, so a prefix reaches a function and an
        // access on one, which nothing else spells: `-((...a) => 1)` is
        // JavaScript's `NaN` and `-(...a) => 1` its syntax error
        expectEdag(compile('export default -(1);').edag, -1)
        expectEdag(compile('export default -((...a) => 1);').edag, ['-', ['=>', 0, [], 1]])
        expectEdag(compile('export default -([1, 2]).length;').edag, ['-', ['.', ['[]', [1, 2]], 'length']])
        // and how far the prefix reaches is the one thing the parentheses
        // change: the access on the negation, against the negation of the
        // access, which is what `-1 .x` is
        expectEdag(compile('export default (-1).x;').edag, ['.', -1, 'x'])
        expectEdag(compile('export default -1 .x;').edag, ['-', ['.', 1, 'x']])
    },
    // Stage A of `spec/operators/README.md`: arithmetic, strict
    // comparison, and bitwise, each the EDAG's own `op2`/`op12`/`op1` shape
    // with both operands lowered and nothing folded — the binary `-`
    // included, told from the unary one the `group` block already covers
    // by arity, never by this tag alone. Folding one would need to say
    // what every operator computes over every value it might see, which is
    // the EDAG's question and not the front end's.
    operators: () => {
        expectEdag(compile('export default 1 + 2 * 3;').edag, ['+', 1, ['*', 2, 3]])
        expectEdag(compile('export default 5 - 2;').edag, ['-', 5, 2])
        expectEdag(compile('export default 2 ** 3 ** 2;').edag, ['**', 2, ['**', 3, 2]])
        expectEdag(compile('export default 1 < 2 << 3;').edag, ['<', 1, ['<<', 2, 3]])
        expectEdag(compile('export default 1 === 2;').edag, ['===', 1, 2])
        expectEdag(compile('export default 1 & 2 | 3 ^ 4;').edag, ['|', ['&', 1, 2], ['^', 3, 4]])
        expectEdag(compile('export default ~1;').edag, ['~', 1])
        // `!` folds nothing either: truthiness is the interpreter's question
        expectEdag(compile('export default !1;').edag, ['!', 1])
        expectEdag(compile('export default !-1;').edag, ['!', -1])
        expectEdag(compile('export default typeof 1;').edag, ['typeof', 1])
        expectEdag(compile('export default typeof typeof -1;').edag, ['typeof', ['typeof', -1]])
        // `instanceof` folds nothing either, and its constructor is the
        // name the source wrote, carried across as the EDAG node's own
        expectEdag(compile('export default [] instanceof Array;').edag, ['instanceof', ['[]', []], 'Array'])
        expectEdag(compile('export default !1 instanceof (Array);').edag, ['instanceof', ['!', 1], 'Array'])
        // the `Number` conversion folds nothing either: what a value
        // converts to is the interpreter's question, and the interpreter
        // answers it as JavaScript's `Number` does, a bigint included
        expectEdag(compile('export default Number("0x10");').edag, ['Number', '0x10'])
        expectEdag(compile('export default -Number(1n) * 2;').edag, ['*', ['-', ['Number', 1n]], 2])
        assertStructurallySame(execute(compile('export default [Number("0x10"), Number(1n), Number([7]), Number(null)];').edag), [16, 1, 7, 0])
        // a computed key is the EDAG's index, `['Number', exp]`: eager in a
        // plain access, whose base and key the comma anchors nothing for,
        // and lazy in a chain's region, where a `const` read only there
        // keeps its anchor and an inlined body's anchors stand under the
        // conversion — the one node the index takes
        expectEdag(compile('const c = [1]; export default [2][Number(c)];').edag, ['.', ['[]', [2]], ['Number', ['[]', [1]]]])
        expectEdag(compile('const n = null; const c = [1]; export default n?.[Number(c)];').edag, [',', [['[]', [1]], ['?.', null, ['Number', ['[]', [1]]]]]])
        expectEdag(compile('const n = null; export default n?.b[Number((() => { const x = null.y; return 0; })())];').edag, ['?.', null, 'b', ['|.', ['Number', [',', [['.', null, 'y'], 0]]]]])
        expectEdag(compile('const n = [5]; export default [n[Number((() => { const x = [7]; return 0; })())], 1];').edag, [',', [['[]', [7]], ['[]', [['.', ['[]', [5]], ['Number', 0]], 1]]]])
        expectEdag(compile('const f = [(...x) => x]; export default f[Number("0")](7);').edag, ['.', ['[]', [['=>', 0, [], ['rest']]]], ['Number', '0'], ['|()', [7]]])
        assertStructurallySame(execute(compile('const xs = [10, 20]; export default [xs[Number("1")], null?.[Number(null.x)]];').edag), [20, undefined])
        // a computed object key is the property's own key operand, lowered
        // as its value is. Key conversion stays before a following value's
        // local prefix; a `const` read there alone is inlined there.
        expectEdag(compile('const c = [1]; export default {[c]: 2};').edag, ['{}', [[':', ['[]', [1]], 2]]])
        expectEdag(compile('export default {[1 + 1]: 2, ["a"]: 3};').edag, ['{}', [[':', ['+', 1, 1], 2], [':', 'a', 3]]])
        expectEdag(compile('export default {[(() => { const x = [7]; return 0; })()]: 1};').edag, [',', [['[]', [7]], ['{}', [[':', 0, 1]]]]])
        expectEdag(compile('export default {[1 + 1]: (() => { const x = [7]; return 0; })()};').edag, ['{}', [[':', ['+', 1, 1], [',', [['[]', [7]], 0]]]]])
        assertStructurallySame(execute(compile('const k = "a"; export default {[k + "b"]: 1, [null]: 2, [[1, 2]]: 3}["ab"];').edag), 1)
        // unary `-` still folds over a numeric literal, even nested inside
        // a binary operator the lowering does not fold
        expectEdag(compile('export default -1 * 2;').edag, ['*', -1, 2])
        // a `const` reached through two operands is one node, as through
        // any other operator
        const shared = compile('const a = [1]; export default a + a;').edag
        expectEdag(shared, ['+', ['[]', [1]], ['[]', [1]]])
        assert(shared instanceof Array && shared[0] === '+', shared)
        assert(shared[1] === shared[2], shared)
    },
    // A conversion remains an EDAG operation over the lowered operand;
    // the interpreter answers values, including represented functions.
    stringConversion: {
        values: () => {
            expectEdag(lowered(['String', 1n]), ['String', 1n])
            expectEdag(lowered(['String', ['Number', '0x10']]), ['String', ['Number', '0x10']])
            expectEdag(lowered(['Number', ['String', 16]]), ['Number', ['String', 16]])
            expectEdag(lowered(['String', returnsOne]), ['String', ['=>', 0, [], 1]])
            assertStructurallySame(execute(lowered(['array', [
                ['String', undefined], ['String', null], ['String', true],
                ['String', -0], ['String', 1n], ['String', ['array', [1, null, 2]]],
                ['String', ['object', []]], ['String', returnsOne],
            ]])), ['undefined', 'null', 'true', '0', '1', '1,,2', '[object Object]', '()=>1'])
        },
        anchors: () => {
            const inlined = anchoredTwo(['array', [1]])
            expectEdag(lowered(['String', inlined]), [',', [['[]', [1]], ['String', 2]]])
            expectEdag(lowered(['&&', false, ['String', inlined]]), ['&&', false, [',', [['[]', [1]], ['String', 2]]]])
            // an operand's unused initializer fails eagerly through String,
            // but stays behind the guard when the conversion is lazy
            const failing = anchoredTwo(['.', null, 'x'])
            assertEq(execute(lowered(['&&', false, ['String', failing]])), false)
        },
        throw: {
            anchoredOperand: () => execute(lowered(['String', anchoredTwo(['.', null, 'x'])])),
        },
    },
    // Source logical operations are the EDAG operators. The left node is
    // established once and is the result where it decides; work in an
    // unselected right operand remains unestablished, including thrown
    // failures.
    lazy: () => {
        expectEdag(compile('export default 1 && 2;').edag, ['&&', 1, 2])
        expectEdag(compile('export default 1 || 2;').edag, ['||', 1, 2])
        expectEdag(compile('export default 1 ?? 2;').edag, ['??', 1, 2])
        expectEdag(compile('export default 1 ? 2 : 3;').edag, ['?:', 1, 2, 3])
        expectEdag(compile('export default 1 || 2 && 3 ? 4 | 5 : 6 ?? 7;').edag, ['?:', ['||', 1, ['&&', 2, 3]], ['|', 4, 5], ['??', 6, 7]])
        expectEdag(compile('export default 1 ? 2 : 3 ? 4 : 5;').edag, ['?:', 1, 2, ['?:', 3, 4, 5]])
        expectEdag(compile('export default -1 ?? ~2;').edag, ['??', -1, ['~', 2]])
        expectEdag(compile('export default (...a) => a && a[0];').edag, ['=>', 0, [], ['&&', ['rest'], ['.', ['rest'], 0]]])
        // a conditional that selects as an operator would is no operator
        expectEdag(compile('export default (...a) => a ? a : a[0];').edag, ['=>', 0, [], ['?:', ['rest'], ['rest'], ['.', ['rest'], 0]]])
        // a `const` reached through a lazy position is the one node it is
        // anywhere
        const shared = compile('const a = [1]; export default a && a;').edag
        expectEdag(shared, ['&&', ['[]', [1]], ['[]', [1]]])
        assert(shared instanceof Array && shared[0] === '&&', shared)
        assert(shared[1] === shared[2], shared)
        // and the laziness is the interpreter's: `false && (1n / 0n)` is
        // `false` with the throwing operand never established, `true ? 1
        // : 1n / 0n` is `1`, and the selected operand is established
        assertEq(execute(compile('export default false && 1n / 0n;').edag), false)
        assertEq(execute(compile('export default true || 1n / 0n;').edag), true)
        assertEq(execute(compile('export default 0 ?? 1n / 0n;').edag), 0)
        assertEq(execute(compile('export default null ?? 5;').edag), 5)
        assertEq(execute(compile('export default true ? 1 : 1n / 0n;').edag), 1)
        assertEq(execute(compile('export default false ? 1n / 0n : 2;').edag), 2)
        assertEq(execute(compile('export default 1 && 2 || 3;').edag), 2)
    },
    // A call in the left operand is one call: the operator's own operand,
    // with no binding to name it again as the result.
    logicalLeftIdentity: () => {
        for (const tag of /** @type {const} */ (['&&', '||', '??'])) {
            const graph = compile(`export default f=>f()${tag}1;`).edag
            expectEdag(graph, ['=>', 1, [], [tag, ['()', ['arg', 0], []], 1]])
        }
    },
    // A `const` reached only through lazy positions is anchored — the
    // comma establishes it at load, as the source's own `const c = null.x;`
    // throws at load whatever `a && c` later decides — where one eager path
    // in is enough to drop the anchor; and an unreached entry covers
    // another only where it reaches it eagerly. The worked examples of
    // the anchoring rule of `spec/operators/README.md`, through the front
    // end.
    lazyAnchored: () => {
        /** `c`'s node, `null.x`, and the array `[a && c, b && c]` over `a = 1`, `b = 2`. @type {Exp} */
        const c = ['.', null, 'x']
        const both = compile('const a = 1; const b = 2; const c = null.x; export default [a && c, b && c];').edag
        expectEdag(both, [',', [c, ['[]', [['&&', 1, c], ['&&', 2, c]]]]])
        assert(both instanceof Array && both[0] === ',', both)
        const [anchored, exported] = both[1]
        assert(exported instanceof Array && exported[0] === '[]', both)
        const [first, second] = exported[1]
        assert(first instanceof Array && second instanceof Array && first[0] === '&&' && second[0] === '&&', both)
        assert(first[2] === anchored && second[2] === anchored, both)
        expectEdag(compile('const a = 1; const c = null.x; export default [c, a && c];').edag, ['[]', [c, ['&&', 1, c]]])
        expectEdag(compile('const a = 1; const c = null.x; export default a && c;').edag, [',', [c, ['&&', 1, c]]])
        expectEdag(compile('const c = null.x; export default c ? 2 : 3;').edag, ['?:', c, 2, 3])
        // a leaf `const` is anchored as a container is, reached lazily
        expectEdag(compile('const a = 1; const c = null.x; export default c ? a : a;').edag, [',', [1, ['?:', c, 1, 1]]])
        expectEdag(compile('const a = 1; const c = null.x; export default a ? c : 2;').edag, [',', [c, ['?:', 1, c, 2]]])
        expectEdag(compile('const a = 1; const c = null.x; export default a ? 2 : c;').edag, [',', [c, ['?:', 1, 2, c]]])
        expectEdag(compile('const a = 1; const c = null.x; export default a || c;').edag, [',', [c, ['||', 1, c]]])
        expectEdag(compile('const a = 1; const c = null.x; export default a ?? c;').edag, [',', [c, ['??', 1, c]]])
        // the transitive case: `c = a && d` reaches `d` lazily, so `d` is
        // anchored beside `c` — anchoring `c` establishes `a && d`, not `d`
        /** @type {Exp} */
        const d = ['.', null, 'y']
        expectEdag(
            compile('const a = 1; const b = 2; const d = null.y; const c = a && d; export default b && c;').edag,
            [',', [d, ['&&', 1, d], ['&&', 2, ['&&', 1, d]]]])
        // and `c = d && a` reaches `d` eagerly, so `c`'s anchor covers it —
        // while `a`, reached lazily and by nothing else, keeps its own
        expectEdag(
            compile('const a = 1; const b = 2; const d = null.y; const c = d && a; export default b && c;').edag,
            [',', [1, ['&&', d, 1], ['&&', 2, ['&&', d, 1]]]])
        // an import likewise, evaluated at load whatever reaches it
        expectEdag(compile('import m from "./m.f.js"; export default 1 && m;').edag, [',', [['.', ['.', ['args'], 0], 'default'], ['&&', 1, ['.', ['.', ['args'], 0], 'default']]]])
        // a function body is a scope of its own with the same rule
        expectEdag(compile('export default (...a) => { const c = null.x; return a && c; };').edag, ['=>', 0, [], [',', [c, ['&&', ['rest'], c]]]])
        // and the anchored `const` is the one node the lazy positions
        // share: the interpreter answers the value with `c` established
        // once, at the comma, and taken by the position that selects it
        assertStructurallySame(execute(compile('const a = 0; const b = 1; const c = [3]; export default [a && c, b && c];').edag), [0, [3]])
    },
    // The comma operator establishes every operand and is the last one's
    // value, so it makes no node where it stands: each discarded operand
    // that is code of its own is anchored where floated code is — the
    // block root, or the lazy operand it stands in — and one that is no
    // code, a reference, a literal or a function, is dropped, its `const`
    // anchored by the scope where nothing else reaches it
    // (`spec/operators/comma/README.md`).
    comma: {
        // the two examples of `spec/operators/comma/README.md`: an alias is the
        // node it names, which the result reaches, and a `const` of its
        // own is anchored
        spec: () => {
            /** @type {Exp} */
            const a = ['[]', []]
            expectEdag(compile('const a = []; const b = a; export default (b, a.length);').edag, ['.', a, 'length'])
            expectEdag(compile('const a = []; const b = a.x; export default (b, a.length);').edag, [',', [['.', a, 'x'], ['.', a, 'length']]])
        },
        // a discarded operand that is code is anchored at the root of the
        // body it stands in, in order, before the value
        body: () => {
            expectEdag(compile('export default (...a) => (a[0], a[1]);').edag, ['=>', 0, [], [',', [['.', ['rest'], 0], ['.', ['rest'], 1]]]])
            expectEdag(compile('export default (...a) => (a.x, a.y, a.z);').edag, ['=>', 0, [], [',', [['.', ['rest'], 'x'], ['.', ['rest'], 'y'], ['.', ['rest'], 'z']]]])
            expectEdag(compile('export default (...a) => ((a.x, a.y), a.z);').edag, ['=>', 0, [], [',', [['.', ['rest'], 'x'], ['.', ['rest'], 'y'], ['.', ['rest'], 'z']]]])
            // through an eager position, an operator's operand, a container
            // item and a call's argument alike
            expectEdag(compile('export default (...a) => 1 + (a.x, 2);').edag, ['=>', 0, [], [',', [['.', ['rest'], 'x'], ['+', 1, 2]]]])
            expectEdag(compile('export default (...a) => [(a.x, 2)];').edag, ['=>', 0, [], [',', [['.', ['rest'], 'x'], ['[]', [2]]]]])
            expectEdag(compile('export default (...a) => -(a.x, 2);').edag, ['=>', 0, [], [',', [['.', ['rest'], 'x'], -2]]])
        },
        // a lazy operand is a block root: what the comma anchors there is
        // established only when the operator selects the operand
        lazy: () => {
            expectEdag(compile('export default (...a) => a[0] && (a.x, 1);').edag, ['=>', 0, [], ['&&', ['.', ['rest'], 0], [',', [['.', ['rest'], 'x'], 1]]]])
            expectEdag(compile('export default (...a) => a[0] ? (a.x, 1) : 2;').edag, ['=>', 0, [], ['?:', ['.', ['rest'], 0], [',', [['.', ['rest'], 'x'], 1]], 2]])
        },
        // a reference, a literal, a function, the `entry` helper, a static
        // function and an intrinsic's helper are no code, so the comma
        // drops them; the value is the last operand's node
        inert: () => {
            expectEdag(compile('export default (...a) => (1, a, () => 1, a[0]);').edag, ['=>', 0, [], ['.', ['rest'], 0]])
            // and one that lowers to a primitive, a negated literal folded
            expectEdag(compile('export default (...a) => (-1, a[0]);').edag, ['=>', 0, [], ['.', ['rest'], 0]])
            // a discarded comma is its operands, discarded in turn: its own
            // inert value is dropped as the flat comma drops it
            const flat = compile('export default (...a) => (a.x, () => 1, 2);').edag
            expectEdag(flat, ['=>', 0, [], [',', [['.', ['rest'], 'x'], 2]]])
            expectEdag(compile('export default (...a) => ((a.x, () => 1), 2);').edag, flat)
            expectEdag(compile('export default (Object.is, (s, a, b) => s.slice(a, b), 2);').edag, 2)
            expectEdag(
                compile('export default ((a, b) => { const x = Object.getOwnPropertyDescriptor(a, b); return x?.enumerable === true; }, (a, b) => { const x = Object.getOwnPropertyDescriptor(a, b); return x?.enumerable ? x.value : undefined; }, 3);').edag,
                3)
            // a `const` the comma names and drops is anchored by its scope
            // as an unreached one, and the function it captured is gone
            expectEdag(compile('const b = [].x; export default (b, 1);').edag, [',', [['.', ['[]', []], 'x'], 1]])
            expectEdag(compile('const b = [].x; export default (() => b, 1);').edag, [',', [['.', ['[]', []], 'x'], 1]])
            // and one reached by an operand the comma keeps is reached
            expectEdag(compile('const b = [].x; export default ([b], 1);').edag, [',', [['[]', [['.', ['[]', []], 'x']]], 1]])
        },
        // the comma's callee is no access, so the call is the plain one
        // over its value: the detached receiver
        detached: () => {
            expectEdag(compile('const f = (...a) => 1; export default (0, f)(2);').edag, ['()', ['=>', 0, [], 1], [2]])
            assertStructurallySame(execute(compile('const o = { f: (...a) => a[0] }; export default (0, o.f)(5);').edag), 5)
        },
        // establishing a discarded operand that fails fails the comma: the
        // assertion form
        execute: () => {
            const source = 'const assert = (...a) => a[0] ? undefined : (() => { throw a[1]; })(); export default (...a) => (assert(a[0] > 0, "neg"), a[0] + 1);'
            const f = value(compile(source).edag)
            assertStructurallySame(assertOk(toData(apply(f, [2]))), 3)
            const [tag, thrown] = call(f, [-1], invoke)
            assertEq(tag, 'error')
            assertStructurallySame(thrown, 'neg')
        },
    },
    // A body `const` is an entry of the body, as a module's is of the
    // module, and lowers the same way: a `const` is one node however many
    // references reach it, an alias is the node it names, and what the
    // returned value does not reach is anchored by the comma rather than
    // dropped — which is the first comma the compiler emits anywhere but a
    // module's root.
    bodyConst: () => {
        const shared = compile('export default (...a) => { const x = [1]; return [x, x]; };').edag
        expectEdag(shared, ['=>', 0, [], ['[]', [['[]', [1]], ['[]', [1]]]]])
        assert(shared instanceof Array && shared[0] === '=>', shared)
        const body = shared[3]
        assert(body instanceof Array && body[0] === '[]', shared)
        // one node, not two equal ones: that is what the `const` is for
        assert(body[1][0] === body[1][1], shared)
        expectEdag(compile('export default (...a) => { const x = 1; return x; };').edag, ['=>', 0, [], 1])
        expectEdag(compile('export default (...a) => { const x = a; return x; };').edag, ['=>', 0, [], ['rest']])
        // an unused alias of the arguments is the node it names, as one of
        // a `const` is, and anchors nothing
        expectEdag(compile('export default (...a) => { const x = a; return 1; };').edag, ['=>', 0, [], 1])
        expectEdag(compile('export default (x) => { const y = x; return 1; };').edag, ['=>', 1, [], 1])
        expectEdag(compile('export default (...a) => { const x = a[0]; const y = [x]; return [y, x]; };').edag, ['=>', 0, [], ['[]', [['[]', [['.', ['rest'], 0]]], ['.', ['rest'], 0]]]])
        // the anchor, inside a body
        expectEdag(compile('export default (...a) => { const x = []; return 1; };').edag, ['=>', 0, [], [',', [['[]', []], 1]]])
        expectEdag(compile('export default (...a) => { const x = null.y; return 1; };').edag, ['=>', 0, [], [',', [['.', null, 'y'], 1]]])
        // an alias is no node of its own, so it anchors nothing
        expectEdag(compile('export default (...a) => { const x = []; const y = x; return y; };').edag, ['=>', 0, [], ['[]', []]])
        // a nested body has its own entries and its own anchor
        expectEdag(compile('export default (...a) => { const x = (...b) => { const y = []; return 1; }; return x; };').edag, ['=>', 0, [], ['=>', 0, [], [',', [['[]', []], 1]]]])
        // each body names its own arguments: two `['args']` nodes, not one,
        // since a node belongs to one scope
        const nested = compile('export default (...a) => { const x = (...b) => b; return [x, a]; };').edag
        assert(nested instanceof Array && nested[0] === '=>', nested)
        const outer = nested[3]
        assert(outer instanceof Array && outer[0] === '[]', nested)
        const inner = outer[1][0]
        assert(inner instanceof Array && inner[0] === '=>', nested)
        assert(inner[3] !== outer[1][1], nested)
    },
    // A `const` or a parameter of a binding pattern is sugar over reads the
    // EDAG has: an object pattern's property an access of the source, an
    // array pattern the source itself if that is an array, a spread of it
    // otherwise, and accesses of the array read, nested patterns reading
    // through — no node of its own, and the
    // written form is the lowered one (spec/bindings/destructuring/README.md).
    destructuring: {
        lowered: () => {
            /** @type {Exp} */
            const source = ['{}', [[':', 'a', null], [':', '%', ['[]', [true, false]]]]]
            /** @type {Exp} */
            const given = ['.', source, '%']
            /** @type {Exp} */
            const read = ['?:', ['instanceof', given, 'Array'], given, ['[]', [['...', given]]]]
            const graph = compile('const { a, "%": [c, d] } = { a: null, "%": [true, false] }; export default [a, c, d];').edag
            expectEdag(graph, ['[]', [['.', source, 'a'], ['.', read, 0], ['.', read, 1]]])
            // the hidden read is one node, however many elements read it
            assert(graph instanceof Array && graph[0] === '[]', graph)
            const [, second, third] = graph[1]
            assert(second instanceof Array && third instanceof Array, graph)
            assert(second[1] === third[1], graph)
            assertStructurallySame(execute(graph), [null, true, false])
            expectEdag(compile('export default (o) => { const { a: { b }, c } = o; return [b, c]; };').edag,
                ['=>', 1, [], ['[]', [['.', ['.', ['arg', 0], 'a'], 'b'], ['.', ['arg', 0], 'c']]]])
            // a property reads the source as any access does, so a `const`
            // naming the source is the source
            expectEdag(compile('const o = { a: [1] }; const { a } = o; export default [a, o.a];').edag,
                ['[]', [['.', ['{}', [[':', 'a', ['[]', [1]]]]], 'a'], ['.', ['{}', [[':', 'a', ['[]', [1]]]]], 'a']]])
            assertStructurallySame(execute(compile('const x = [1, 2]; const [a, b] = x; export default [b, a];').edag), [2, 1])
            assertStructurallySame(execute(compile('const { length } = "a😀"; export default length;').edag), 3)
            // a parameter pattern is the body `const` of the argument: the
            // one graph, under an expression body as under a block
            expectEdag(compile('export default ({ a: { b }, c }) => [b, c];').edag,
                ['=>', 1, [], ['[]', [['.', ['.', ['arg', 0], 'a'], 'b'], ['.', ['arg', 0], 'c']]]])
            expectEdag(compile('export default ({ a: { b }, c }) => { return [b, c]; };').edag,
                ['=>', 1, [], ['[]', [['.', ['.', ['arg', 0], 'a'], 'b'], ['.', ['arg', 0], 'c']]]])
            // and one fixed parameter, whatever it binds
            expectEdag(compile('export default ([a], b, { c }) => [a, b, c];').edag,
                ['=>', 3, [], ['[]', [['.', ['?:', ['instanceof', ['arg', 0], 'Array'], ['arg', 0], ['[]', [['...', ['arg', 0]]]]], 0], ['arg', 1], ['.', ['arg', 2], 'c']]]])
        },
        written: () => {
            /** @type {(source: string, expected: string) => void} */
            const writes = (source, expected) => assertEq(unwrap(tryModuleStringify(unresolved(unwrap(parse('')(source))).edag)), expected)
            writes('const x = [1, 2]; const [a, b] = x; export default [b, a];', 'const $0=[1,2];const $1=$0 instanceof Array?$0:[...$0];export default [$1[1],$1[0]];')
            // Preserve the earlier property read before the array expansion.
            writes('const { a, "%": [c, d] } = { a: null, "%": [true, false] }; export default [a, c, d];',
                'const $0={"a":null,"%":[true,false]};const $1=$0.a;const $2=$0["%"];const $3=$2 instanceof Array?$2:[...$2];export default [$1,$3[0],$3[1]];')
            writes('export default (...r) => { const [x, y] = r; return [y, x]; };', 'export default (...$0)=>{const $1=$0 instanceof Array?$0:[...$0];return [$1[1],$1[0]];};')
            writes('const x = {}; const {} = x; const [] = x; export default 1;', 'const $0={};const $1=$0.length;const $2=$0 instanceof Array?$0:[...$0];export default 1;')
            // a parameter pattern's reads open the body, and an object
            // pattern's are accesses of the argument, which need no entry
            writes('export default ([a, b], c) => [b, a, c];', 'export default ($0,$1)=>{const $2=$0 instanceof Array?$0:[...$0];return [$2[1],$2[0],$1];};')
            writes('export default ({ a: { b }, c }) => [b, c];', 'export default ($0)=>[$0.a.b,$0.c];')
            writes('export default ([]) => 0;', 'export default ($0)=>{const $1=$0 instanceof Array?$0:[...$0];return 0;};')
            writes('export default ({}) => 0;', 'export default ($0)=>{const $1=$0.length;return 0;};')
        },
        // JavaScript's own semantics, which the two reads give: an array
        // pattern reads an array as it is and anything else through
        // `GetIterator` as a spread does, so a string yields code points
        // and a source that is not iterable fails; an
        // object pattern reads through `RequireObjectCoercible`, so a
        // nullish source fails and a primitive one owns nothing it names.
        semantics: () => {
            assertStructurallySame(execute(compile('const [a, b] = "a😀"; export default [a, b];').edag), ['a', '😀'])
            assertStructurallySame(execute(compile('const { a } = 1; export default a;').edag), undefined)
            /** @type {(source: string) => void} */
            const fails = source => { assertError(memo(assertOk(analysis(compile(source).edag)))({ args: [] })) }
            fails('const [a] = {}; export default a;')
            fails('const { a } = null; export default a;')
            // every read is established, read or not: a nested pattern over
            // a missing property fails at load, as in JavaScript
            fails('const { a: { b } } = {}; export default 1;')
            fails('const [a] = {}; export default 1;')
            // an empty pattern keeps its failure, and nothing else
            assertStructurallySame(execute(compile('const [] = [1]; const {} = 1; export default 2;').edag), 2)
            fails('const {} = null; export default 1;')
            fails('const [] = {}; export default 1;')
            // a body's pattern, at every call
            const fn = value(compile('export default (...r) => { const [x, y] = r; return [y, x]; };').edag)
            assertStructurallySame(assertOk(toData(apply(fn, [1, 2]))), [2, 1])
            const chars = value(compile('export default (s) => { const [x, y] = s; return [y, x]; };').edag)
            assertStructurallySame(assertOk(toData(apply(chars, ['ab']))), ['b', 'a'])
            const swapped = value(compile('export default (o) => { const { a: { b }, c } = o; return [b, c]; };').edag)
            assertStructurallySame(assertOk(toData(apply(swapped, [{ a: { b: 1 }, c: 2 }]))), [1, 2])
            // a parameter's pattern, at every call, with the argument's
            // failure — the check JavaScript gives a caller through an
            // empty pattern included — and `undefined` for a missing argument's
            // property as an access gives it, where a nullish one fails
            const parameter = value(compile('export default ({ a: { b }, c }, [d]) => [b, c, d];').edag)
            assertStructurallySame(assertOk(toData(apply(parameter, [{ a: { b: 1 }, c: 2 }, 'x']))), [1, 2, 'x'])
            /** @type {(fn: Value, args: Values) => void} */
            const refuses = (fn, args) => { assertError(call(fn, args, invoke)) }
            refuses(parameter, [{}, 'x'])
            refuses(parameter, [{ a: {} }, {}])
            refuses(value(compile('export default ([]) => 0;').edag), [{}])
            refuses(value(compile('export default ({}) => 0;').edag), [null])
            assertStructurallySame(assertOk(toData(apply(value(compile('export default ({ a }, [b]) => [a, b];').edag), [1, '😀']))), [undefined, '😀'])
            refuses(value(compile('export default ({ a }) => a;').edag), [])
        },
    },
    // A node of a linked graph is its module's: the one that reaches it
    // without passing what its own imports selected. A JSON document has no
    // file to name, and a node no module made has no owner.
    owner: () => {
        const [modules, program] = assertOk(virtualAt({
            'a.f.js': file('import s, { t } from "./s.f.js"; import one from "./one.f.js"; import j from "./j.json" with { type: "json" }; const own = [s, s, one]; export default [own, () => own, t, j];'),
            's.f.js': file('const shared = [42]; export const t = { shared }; export default shared;'),
            'one.f.js': file('export default 1;'),
            'j.json': file('[7]'),
        })(resolveOver('a.f.js', null))[1])
        const [own, held, t, j] = /** @type {readonly Exp[]} */ (/** @type {readonly unknown[]} */ (_defaultExport(program))[1])
        assertEq(_owner(modules, own), 'a.f.js')
        assertEq(_owner(modules, held), 'a.f.js')
        assertEq(_owner(modules, /** @type {Exp} */ (/** @type {readonly (readonly unknown[])[]} */ (own)[1][0])), 's.f.js')
        assertEq(_owner(modules, t), 's.f.js')
        assertEq(_owner(modules, j), null)
        assertEq(_owner(modules, ['[]', []]), null)
        // what a diagnostic adds for a node: its file, or nothing
        assertEq(_origin(modules, t), ', in s.f.js')
        assertEq(_origin(modules, j), '')
        assertEq(_origin(modules, null), '')
    },
    // Modules linked one after another hand on what their values establish,
    // and each graph is the one linked without that.
    established: () => {
        const root = {
            'data.json': file('{"n":[1,2]}'),
            'base.f.js': file('import d from "./data.json" with {type:"json"}; const t = [d, d.n]; export const f = x => [x, t]; export const g = f(1); export default t;'),
            'a.f.js': file('import b, { f, g } from "./base.f.js"; export const a = f(g); export default [b, a, f(2)];'),
            'b.f.js': file('import a, { a as x } from "./a.f.js"; import d from "./data.json" with {type:"json"}; import { g } from "./base.f.js"; const y = x[0]; export default [g, y, d, a];'),
            'bad.f.js': file('import { g } from "./a.f.js"; export default g;'),
        }
        const alone = _programOver(pureOk(_linking), ({ exports }) => exports)
        const [elsewhere] = unwrap(virtualAt(root)(alone('base.f.js', null))[1])
        // over no module, and over some that were linked without handing on
        for (const from of [null, elsewhere]) {
            /** @type {_Linked} */
            let over = from
            for (const path of ['a.f.js', 'base.f.js', 'b.f.js', 'a.f.js']) {
                /** @type {readonly [_Linked, Exp]} */
                const [next, graph] = unwrap(virtualAt(root)(resolveOver(path, over))[1])
                assertStructurallySame(graph, unwrap(virtualAt(root)(alone(path, null))[1])[1])
                over = next
            }
            assertEq(virtualAt(root)(resolveOver('bad.f.js', over))[1][0], 'error')
        }
    },
    // The imports bound: the linked program is one EDAG, the imported
    // module's node where the importer's parameter was, and no path in it.
    // Linked over the modules an earlier link completed, a program binds
    // the module the two share as the same EDAG node, and does not read
    // its file again: here it is empty the second time.
    resolveOver: () => {
        const [linkedModules, a] = assertOk(virtualAt({
            'a.f.js': file('import s from "./s.f.js"; export default [s];'),
            's.f.js': file('export default [42];'),
        })(resolveOver('a.f.js', null))[1])
        const [, b] = assertOk(virtualAt({
            'b.f.js': file('import s from "./s.f.js"; export default { s: s };'),
            's.f.js': file(''),
        })(resolveOver('b.f.js', linkedModules))[1])
        const [first, second] = [_defaultExport(a), _defaultExport(b)]
        expectEdag(second, ['{}', [[':', 's', ['[]', [42]]]]])
        assert(first instanceof Array && first[0] === '[]' && second instanceof Array && second[0] === '{}')
        assertEq(second[1][0][2], first[1][0])
        // a link that fails is reported as `resolve` reports it
        assertEq(virtualAt({ 'c.f.js': file('export default ;') })(resolveOver('c.f.js', linkedModules))[1][0], 'error')
    },
    resolve: {
        alone: () => {
            expectEdag(program({ 'a.f.js': file('export default [1, { b: 2n }];') })('a.f.js'), ['[]', [1, ['{}', [[':', 'b', 2n]]]]])
        },
        // one import reached twice is one node, the imported module's
        bound: () => {
            const root = { 'a.f.js': file('import b from "./b.f.js"; export default [b, b];'), 'b.f.js': file('const x = [1]; export default { x: x };') }
            const edag = program(root)('a.f.js')
            expectEdag(edag, ['[]', [['{}', [[':', 'x', ['[]', [1]]]]], ['{}', [[':', 'x', ['[]', [1]]]]]]])
            assert(edag instanceof Array && edag[0] === '[]' && edag[1][0] === edag[1][1], edag)
        },
        // a diamond joins at one node: `d` is resolved once and both paths
        // to it bind the same EDAG, as the issue requires of a link
        diamond: () => {
            const root = {
                'a.f.js': file('import b from "./b.f.js"; import c from "./c.f.js"; export default [b, c];'),
                'b.f.js': file('import d from "./d.f.js"; export default { b: d };'),
                'c.f.js': file('import d from "./d.f.js"; export default { c: d };'),
                'd.f.js': file('export default [42];'),
            }
            const edag = program(root)('a.f.js')
            expectEdag(edag, ['[]', [['{}', [[':', 'b', ['[]', [42]]]]], ['{}', [[':', 'c', ['[]', [42]]]]]]])
            assert(edag instanceof Array && edag[0] === '[]', edag)
            const [b, c] = edag[1]
            assert(b instanceof Array && b[0] === '{}' && c instanceof Array && c[0] === '{}', edag)
            const [bd] = b[1]
            const [cd] = c[1]
            assert(bd instanceof Array && bd[0] === ':' && cd instanceof Array && cd[0] === ':' && bd[2] === cd[2], edag)
        },
        // the path is resolved against the importer's, so a module in a
        // directory imports its sibling and its parent's file by name
        paths: () => {
            const root = {
                dir: { 'a.f.js': file('import s from "./s.f.js"; import p from "../p.f.js"; export default [s, p];'), 's.f.js': file('export default 1;') },
                'p.f.js': file('export default 2;'),
            }
            expectEdag(program(root)('dir/a.f.js'), ['[]', [1, 2]])
        },
        // a module whose EDAG is `null` is recorded and found again: the
        // record boxes it, since `null` is also what an absent record says
        nullModule: () => {
            const root = { 'a.f.js': file('import n from "./n.f.js"; import m from "./n.f.js"; export default [n, m];'), 'n.f.js': file('export default null;') }
            expectEdag(program(root)('a.f.js'), ['[]', [null, null]])
        },
        // a JSON module, imported `with { type: "json" }`, is the tree its
        // document denotes, as `transpile` reads it; the root read as a
        // program is a JSON module by its extension, and an attribute that
        // disagrees with the extension is refused, as JavaScript refuses it
        json: () => {
            const root = { 'a.f.js': file('import j from "./j.json" with { type: "json" }; export default [j, j];'), 'j.json': file('{"a": [1, null, "s"], "b": {}}') }
            const edag = program(root)('a.f.js')
            expectEdag(edag, ['[]', [['{}', [[':', 'a', ['[]', [1, null, 's']]], [':', 'b', ['{}', []]]]], ['{}', [[':', 'a', ['[]', [1, null, 's']]], [':', 'b', ['{}', []]]]]]])
            assert(edag instanceof Array && edag[0] === '[]' && edag[1][0] === edag[1][1], edag)
            expectEdag(program({ 'j.json': file('[true, 2.5]') })('j.json'), ['[]', [true, 2.5]])
            assertEq(linkRefusal({ ...root, 'a.f.js': file('import j from "./j.json"; export default [j];') })('a.f.js'), 'a JSON module needs the import attribute with { type: "json" } at no position')
            assertEq(linkRefusal({ 'a.f.js': file('import j from "./j.f.js" with { type: "json" }; export default [j];'), 'j.f.js': file('[1]') })('a.f.js'), 'only a JSON module is imported with { type: "json" } at no position')
            // a file met before is refused all the same when a later import
            // misspells it: the contract is the import's, not the file's
            assertEq(linkRefusal({ ...root, 'a.f.js': file('import j from "./j.json" with { type: "json" }; import k from "./j.json"; export default [j, k];') })('a.f.js'), 'a JSON module needs the import attribute with { type: "json" } at no position')
            assertEq(linkRefusal({ 'a.f.js': file('import m from "./m.f.js"; import k from "./m.f.js" with { type: "json" }; export default [m, k];'), 'm.f.js': file('export default 1;') })('a.f.js'), 'only a JSON module is imported with { type: "json" } at no position')
        },
        // the failures `transpile` reports, reported the same way
        refused: () => {
            assertEq(linkRefusal({ 'a.f.js': file('import b from "./b.f.js"; export default [b];') })('a.f.js'), 'file not found at no position')
            assertEq(linkRefusal({})('a.f.js'), 'file not found at no position')
            assertEq(linkRefusal({ 'a.f.js': file('import b from "./b.f.js"; export default [b];'), 'b.f.js': file('import a from "./a.f.js"; export default [a];') })('a.f.js'), 'circular dependency at no position')
            assertEq(linkRefusal({ 'a.f.js': file('import a from "./a.f.js"; export default [a];') })('a.f.js'), 'circular dependency at no position')
            assertEq(linkRefusal({ 'a.f.js': file('import b from "./b.f.js"; export default [b];'), 'b.f.js': file('export default [;') })('a.f.js'), 'unexpected token at 1:17')
            assertEq(linkRefusal({ 'a.f.js': file('import j from "./j.json" with { type: "json" }; export default [j];'), 'j.json': file('{') })('a.f.js'), 'unexpected end at no position')
        },
        // an anchor is linked as any node is: an imported module's anchored
        // `const` is in the program, and an import the export does not
        // reach is the imported module's EDAG, anchored
        anchored: () => {
            expectEdag(program({ 'a.f.js': file('import b from "./b.f.js"; export default [b];'), 'b.f.js': file('const x = 1; export default 2;') })('a.f.js'), ['[]', [[',', [1, 2]]]])
            expectEdag(program({ 'a.f.js': file('import b from "./b.f.js"; export default 1;'), 'b.f.js': file('export default 2;') })('a.f.js'), [',', [2, 1]])
            expectEdag(program({ 'a.f.js': file('import b from "./b.f.js"; export default 1;'), 'b.f.js': file('const x = 1; export default 2;') })('a.f.js'), [',', [[',', [1, 2]], 1]])
            // two imports of one module are one node once bound, so the
            // unreached one is anchored only where the node is not already
            // in the graph; before binding they are two parameters demanded
            // in declaration order, ahead of the result's reads.
            const twice = { 'a.f.js': file('import m from "./m.f.js"; import n from "./m.f.js"; export default [m];'), 'm.f.js': file('export default [1];') }
            expectEdag(program(twice)('a.f.js'), ['[]', [['[]', [1]]]])
            expectEdag(compile('import m from "./m.f.js"; import n from "./m.f.js"; export default [m];').edag, [',', [['.', ['.', ['args'], 0], 'default'], ['.', ['.', ['args'], 1], 'default'], ['[]', [['.', ['.', ['args'], 0], 'default']]]]])
            expectEdag(program({ ...twice, 'a.f.js': file('import m from "./m.f.js"; import n from "./m.f.js"; export default 1;') })('a.f.js'), [',', [['[]', [1]], 1]])
        },
    },
    // A `throw` lowers to the EDAG's own `['throw', v]`, the node a body or
    // a module that ends in the statement is: a body's value, with the
    // `const`s it does not reach anchored before it as any body's are; a
    // module's computation in place of its export object, with no export
    // for a name to select — importing one from it is refused, and an
    // import for its effect alone anchors the throw in the importer.
    // A guard, `if (c) { … }`, is sugar: the fold makes of it the conditional
    // of two calls the lowering inlines, so a guarded body and the
    // conditional-with-block spelling of the same body are one graph, and
    // `if` adds no node. A `const` before the guard is the scope's, anchored
    // eagerly where only an arm reads it; one after the guard is reached from
    // the alternate alone, an unused one anchored at the alternate's comma.
    guards: {
        graphs: () => {
            expectEdag(compile('export default (a) => { if (a) { return 1; } return 2; };').edag, ['=>', 1, [], ['?:', ['arg', 0], 1, 2]])
            /** @type {Exp} */
            const one = ['[]', [1]]
            expectEdag(compile('export default (a) => { if (a) { const x = [1]; return [x, x]; } return 0; };').edag, ['=>', 1, [], ['?:', ['arg', 0], ['[]', [one, one]], 0]])
            expectEdag(compile('export default (m) => { const a = [1]; if (m) { return a; } return 0; };').edag, ['=>', 1, [], [',', [one, ['?:', ['arg', 0], one, 0]]]])
            expectEdag(compile('export default (m) => { const a = [1]; if (m) { return a; } return a; };').edag, ['=>', 1, [], [',', [one, ['?:', ['arg', 0], one, one]]]])
            expectEdag(compile('export default (a) => { if (a) { throw 1; } const y = [2]; return y; };').edag, ['=>', 1, [], ['?:', ['arg', 0], ['throw', 1], ['[]', [2]]]])
            expectEdag(compile('export default (a) => { if (a) { throw 1; } const z = [2]; return 1; };').edag, ['=>', 1, [], ['?:', ['arg', 0], ['throw', 1], [',', [['[]', [2]], 1]]]])
            expectEdag(compile('export default (n) => { if (n < 0) { return -1; } if (n > 0) { return 1; } return 0; };').edag, ['=>', 1, [], ['?:', ['<', ['arg', 0], 0], -1, ['?:', ['>', ['arg', 0], 0], 1, 0]]])
            /** @type {Exp} */
            const rest = ['rest']
            expectEdag(compile('export default (...a) => { if (a[0]) { return a; } return a[1]; };').edag, ['=>', 0, [], ['?:', ['.', rest, 0], rest, ['.', rest, 1]]])
        },
        // the graph is the one the conditional-with-block spelling has, node
        // for node: sharing included, since a `const` of an arm is one node
        // however many references reach it
        sameAsSpelled: () => {
            /** @type {(guarded: string, spelled: string) => void} */
            const same = (guarded, spelled) => assertStructurallySame(compile(guarded).edag, compile(spelled).edag)
            same('export default (a) => { if (a) { const x = [1]; return [x, x]; } return 0; };', 'export default (a) => a ? (() => { const x = [1]; return [x, x]; })() : 0;')
            same('export default (m) => { const a = [1]; if (m) { return a; } return 0; };', 'export default (m) => { const a = [1]; return m ? a : 0; };')
            same('export default (a) => { if (a) { throw 1; } const y = [2]; return y; };', 'export default (a) => a ? (() => { throw 1; })() : (() => { const y = [2]; return y; })();')
            same('export default (a) => { if (a) { throw 1; } const z = [2]; return 1; };', 'export default (a) => a ? (() => { throw 1; })() : (() => { const z = [2]; return 1; })();')
            const shared = compile('export default (a) => { if (a) { const x = [1]; return [x, x]; } return 0; };').edag
            const arm = /** @type {readonly any[]} */ (/** @type {readonly any[]} */ (shared)[3])[2]
            assert(arm[1][0] === arm[1][1], shared)
        },
        // what a guarded function computes, through the memo executor
        run: () => {
            const sign = value(compile('export default (n) => { if (n < 0) { return -1; } if (n > 0) { return 1; } return 0; };').edag)
            assertStructurallySame([apply(sign, [-5]), apply(sign, [0]), apply(sign, [5])], [-1, 0, 1])
            const guarded = value(compile('export default (a) => { if (a) { const x = [1]; return [x, x]; } return 0; };').edag)
            assertStructurallySame(assertOk(toData(apply(guarded, [true]))), [[1], [1]])
            assertEq(apply(guarded, [false]), 0)
        },
    },
    throws: {
        body: () => {
            expectEdag(compile('export default () => { throw 1; };').edag, ['=>', 0, [], ['throw', 1]])
            /** @type {Exp} */
            const x = ['.', ['rest'], 0]
            expectEdag(compile('export default (...a) => { const x = a[0]; throw [x, x]; };').edag, ['=>', 0, [], ['throw', ['[]', [x, x]]]])
            expectEdag(compile('export default () => { const x = []; throw 1; };').edag, ['=>', 0, [], [',', [['[]', []], ['throw', 1]]]])
            expectEdag(fromFast({ statements: [], exit: ['throw', 1] }), ['throw', 1])
        },
        module: () => {
            const { imports, edag } = unresolved(unwrap(parse('')('throw "x";')))
            assertEq(imports.length, 0)
            expectEdag(edag, ['throw', 'x'])
            expectEdag(unresolved(unwrap(parse('')('const a = []; throw 1;'))).edag, [',', [['[]', []], ['throw', 1]]])
            expectEdag(unresolved(unwrap(parse('')('export const a = [1]; throw a;'))).edag, ['throw', ['[]', [1]]])
            // the module helpers: no export, and the throw is its own selection
            assertStructurallySame(_moduleExports(['throw', 1]), [])
            assertStructurallySame(_moduleExports([',', [['[]', []], ['throw', 1]]]), [])
            assertEq(_moduleThrows(['throw', 1]), true)
            assertEq(_moduleThrows([',', [['[]', []], ['throw', 1]]]), true)
            assertEq(_moduleThrows([',', [['[]', []], ['{}', []]]]), false)
            assertEq(_moduleThrows(1), false)
            /** @type {Exp} */
            const t = ['throw', 1]
            assert(_defaultExport(t) === t)
        },
        linked: () => {
            const dep = file('throw "boom";')
            assertEq(linkRefusal({ 'main.f.js': file('import d from "./dep.f.js"; export default d;'), 'dep.f.js': dep })('main.f.js'), 'module has no default export at no position')
            assertEq(linkRefusal({ 'main.f.js': file('import { a } from "./dep.f.js"; export default a;'), 'dep.f.js': file('export const a = 1; throw a;') })('main.f.js'), 'module has no a export at no position')
            expectEdag(program({ 'main.f.js': file('import {} from "./dep.f.js"; export default 1;'), 'dep.f.js': dep })('main.f.js'), [',', [['throw', 'boom'], 1]])
        },
    },
}
