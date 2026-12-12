/**
 * Proofs of [how a program links L1](./module.f.js): the linked names, the
 * names that a term calls or reads, `link`, `linkAny`, `linkString`,
 * `linkHeap`, `linkCrossing` and `errorTable`.
 *
 * @module
 *
 * @import { Block } from '../../../js/ast/types.ts'
 * @import { Module, Term } from '../../types.ts'
 */

import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { checkPlain } from '../../check/module.f.js'
import {
    add, as, block, bool, br, call, call_ref, codeOf, codeUnit, constant, f64, f64c, field, fn, get, i, let_, lit, loop, make, match, never, only, own, trap, true_, trunc_sat, u, variant,
} from '../../module.f.js'
import { any, builder, func, l0, memory, object, ref, string, units } from '../../l0/module.f.js'
import { checkedWithHeap, module as anyModule, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { iface as arraysIface } from '../../runtime/containers/module.f.js'
import { withFunctions } from '../../runtime/functions/module.f.js'
import { counted as countedHeap, iface as heapIface, module as releaseHeap } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'
import { module as stringModule } from '../../runtime/string/ir.f.js'
import { native } from '../../native/module.f.js'
import { print } from '../../print/module.f.js'
import { sourceOf } from '../testlib.f.js'
import { holding, ledger } from '../../testlib.f.js'
import {
    bracketBodyName, bracketCodeName, crossImports, errorTable, link, linkAny, linkBrackets, linkCrossing, linkHeap, linkString, linkedAnyHostNames, linkedAnyName, linkedCrossingName, linkedHeapHostNames, linkedHeapName, linkedName, linkedStringName, rootConstants, uses,
} from './module.f.js'

/**
 * A term of every kind, which calls, reads and names a function and a
 * constant that `name` gives the names of: `add` and `#c0` as L1 has them,
 * `l1.add` and `l1.#c0` as a program links them.
 *
 * @type {(name: (k: string) => string) => Term}
 */
const everyKind = name => block('B', f64, let_('x', trunc_sat(u(8), lit(f64c, 1)), let_('y', add(get('x'), lit(f64c, 2)),
    let_('c', codeOf(name('add')), let_('r', call_ref(get('c'), [call('self', name('add'), [call('Any', 'from_f64', [constant('self', name('#c0'))])])]), let_('m', make([['k', get('r')]]),
        let_('v', variant(bool, 'true', make([])), match(true_, [
            [['true'], null, br('B', field(get('m'), 'k'))],
            [null, null, loop('L', [['i', f64, constant('Any', 'undefined')]], trap('t'))],
        ]))))))))

/** The normalized FAST of a module's text, which imports nothing. @type {(text: string) => Block} */
const fast = text => assertOk(sourceOf(text)).fast

export const proof = {
    linkedName: () => assertEq(linkedName('add'), 'l1.add'),
    linkedAnyName: () => assertEq(linkedAnyName('kind'), 'any.kind'),
    linkedAnyHostNames: () => assertEq(linkedAnyHostNames.join(' '), 'any.ir_object any.forget any.length any.host_item any.host_value any.host_kind any.host_units any.host_units_length any.host_raw_item any.host_raw_key any.host_crossed any.host_string any.host_dup any.array_begin any.array_push any.array_seal any.object_begin any.object_push any.object_seal any.function_length any.host_frame_length any.host_frame_item any.big_alloc any.big_finish any.host_big_count any.host_big_sign any.host_big_limbs'),
    // A call of the module's own, a code of it and a read of its constant, at any depth; nothing of an interface.
    uses: () => assertEq(uses(everyKind(k => k)).join(), 'add,add,#c0'),
    link: () => {
        assertEq(assertError(link({ imports: l0, functions: [], exports: [] })({ imports: l0.slice(0, 1), functions: [], exports: [] })), 'L1 imports Any String BigInt Containers Functions, and the program Any')
        // a program's own `Arrays` need be no import of L1's (an L1 that builds NaNVM's arrays, until 7e)
        assertEq(assertOk(link({ imports: l0, functions: [], exports: [] })({ imports: [...l0, ['Arrays', arraysIface]], functions: [], exports: [] })).imports.length, l0.length + 1)
        // an L1 lowered with `containers: true` builds arrays of the IR heap, as the program does (no-Rust 7d3)
        const withArraysL1 = /** @type {Module} */ ({ imports: [...l0, ['Arrays', arraysIface]], functions: [], exports: [] })
        assertEq(assertOk(link(withArraysL1)({ imports: [...l0, ['Arrays', arraysIface]], functions: [], exports: [] })).imports.length, l0.length + 1)
        // and a program that builds no arrays of the IR heap refuses it
        assertEq(assertError(link(withArraysL1)({ imports: l0, functions: [], exports: [] })), 'L1 imports Any String BigInt Containers Functions Arrays, and the program Any String BigInt Containers Functions')
        /** @type {Module} */
        const l1 = {
            imports: [],
            constants: [['#c0', { type: f64, value: call('self', 'other', []) }], ['#c1', { type: f64, value: lit(f64c, 2) }]],
            functions: [['all', fn([], f64, everyKind(k => k))], ['add', fn([], f64, lit(f64c, 0))], ['other', fn([], f64, lit(f64c, 1))]],
            exports: [],
        }
        const fns = /** @type {const} */ ([['f', fn([], f64, call('self', 'l1.all', []))], ['g', fn([], f64, call('self', 'f', []))]])
        // What the program reaches links, by its linked name, a constant of L1 through what it calls too; what it does not
        // reach stays out.
        assertStructurallySame(assertOk(link(l1)({ imports: [], functions: fns, exports: ['f', 'g'] })), {
            imports: [],
            constants: [['l1.#c0', { type: f64, value: call('self', 'l1.other', []) }]],
            functions: [...fns, ['l1.all', fn([], f64, everyKind(linkedName))], ['l1.add', fn([], f64, lit(f64c, 0))], ['l1.other', fn([], f64, lit(f64c, 1))]],
            exports: ['f', 'g'],
        })
        // L1 without constants, and what a constant of the program calls.
        /** @type {Module['constants']} */
        const own = [['#c0', { type: f64, value: call('self', 'l1.add', []) }]]
        assertStructurallySame(assertOk(link({ imports: [], functions: l1.functions, exports: [] })({ imports: [], constants: own, functions: [], exports: [] })), {
            imports: [],
            constants: own,
            functions: [['l1.add', fn([], f64, lit(f64c, 0))]],
            exports: [],
        })        // A program's own name that is a reached linked name is refused, as linkAny and linkString refuse one.
        assertEq(assertError(link(l1)({
            imports: [],
            functions: [['f', fn([], f64, call('self', 'l1.add', []))], ['l1.add', fn([], f64, lit(f64c, 3))]],
            exports: ['f'],
        })), 'l1.add is already a function or constant of the program')
    },
    // `link` takes L1 alone (todo/independent-ir-examples.md, I6): a provider of an interface that the program imports
    // is no L1, since nothing redirects the program's calls of it, and the imports of the two are not the same.
    linkIndependent: () => assertEq(assertError(link(ledger)(holding)), 'L1 imports Memory, and the program Token'),
    // Each constant that may hold a long IR string, and is no read of Any's own constant, is rooted as init makes it;
    // the rest stay as they are, and a program that imports no Any is refused.
    rootConstants: () => {
        /** @type {Module} */
        const program = {
            imports: [l0[0]],
            constants: [
                ['#c0', { type: any, value: call('Any', 'from_f64', [lit(f64c, 1)]) }],
                ['#c1', { type: only(any, 'string'), value: call('String', 'concat', [constant('self', '#c0'), constant('self', '#c0')]) }],
                ['#c2', { type: only(any, 'number'), value: call('Any', 'from_f64', [lit(f64c, 2)]) }],
                ['#c3', { type: any, value: constant('Any', 'undefined') }],
                ['#c4', { type: f64, value: lit(f64c, 3) }],
                ['#c5', { type: only(any, 'bigint'), value: get('b') }],
            ],
            functions: [],
            exports: [],
        }
        const rooted = assertOk(rootConstants(program))
        /** @type {(k: string, v: Term) => Term} */
        const wrapped = (k, v) => let_(`root.${k}`, v, x => let_(`rooted.${k}`, call('Any', 'root_constant', [x]), () => x))
        assertStructurallySame(rooted.constants?.map(([k, c]) => [k, c.value]), [
            ['#c0', wrapped('#c0', call('Any', 'from_f64', [lit(f64c, 1)]))],
            ['#c1', wrapped('#c1', call('String', 'concat', [constant('self', '#c0'), constant('self', '#c0')]))],
            ['#c2', call('Any', 'from_f64', [lit(f64c, 2)])],
            ['#c3', constant('Any', 'undefined')],
            ['#c4', lit(f64c, 3)],
            // a long bigint is a block of the IR heap too
            ['#c5', wrapped('#c5', get('b'))],
        ])
        assertEq(assertError(rootConstants({ ...program, imports: [] })), 'the program imports no Any')
        // a program with no constants gets none
        assertStructurallySame(assertOk(rootConstants({ imports: program.imports, functions: [], exports: [] })).constants, [])
        // an array constant takes a root only where the program builds its arrays in the IR heap
        const arrayConstant = /** @type {const} */ (['#a', { type: only(any, 'array'), value: get('a') }])
        const arrays = { imports: program.imports, constants: [arrayConstant], functions: [], exports: [] }
        assertStructurallySame(assertOk(rootConstants(arrays)).constants?.map(([, c]) => c.value), [get('a')])
        assertStructurallySame(assertOk(rootConstants({ ...arrays, imports: [...program.imports, ['Arrays', arraysIface]] })).constants?.map(([, c]) => c.value),
            [wrapped('#a', get('a'))])
        // so does an object constant
        const objectConstant = /** @type {const} */ (['#o', { type: only(any, 'object'), value: get('o') }])
        const objects = { ...arrays, imports: [...program.imports, /** @type {const} */ (['Arrays', arraysIface])], constants: [objectConstant] }
        assertStructurallySame(assertOk(rootConstants(objects)).constants?.map(([, c]) => c.value), [wrapped('#o', get('o'))])
        // a function constant takes a root only where the program makes its functions in the IR heap
        const functions = /** @type {const} */ ({ ...objects, constants: [/** @type {const} */ (['#f', { type: only(any, 'function'), value: get('f') }])] })
        assertStructurallySame(assertOk(rootConstants(functions)).constants?.map(([, c]) => c.value), [get('f')])
        assertStructurallySame(assertOk(rootConstants(functions, true)).constants?.map(([, c]) => c.value), [wrapped('#f', get('f'))])
    },
    linkAny: () => {
        /** @type {Module} */
        const any = {
            imports: [ref],
            defines: {
                name: 'Any',
                types: [['any', {
                    variants: ['undefined', 'number'],
                    kind: 'kind',
                    carrier: 'i64',
                    dup: 'dup',
                    drop: 'drop',
                    copy: ['undefined', 'number'],
                }]],
            },
            constants: [['undefined', { type: f64, value: lit(f64c, 0) }]],
            functions: [
                ['isRef', fn([], f64, lit(f64c, 0))],
                ['dup', fn([], f64, call('self', 'isRef', []))],
                ['drop', fn([], f64, call('self', 'isRef', []))],
                ['kind', fn([], f64, call('self', 'isRef', []))],
                ['from_f64', fn([], f64, lit(f64c, 1))],
                ['keep', fn([], f64, lit(f64c, 2))],
                // everyKind covers each case of the linker's walker (incl. Any and self).
                ['all', fn([], f64, everyKind(k => k))],
            ],
            exports: ['kind', 'from_f64', 'keep'],
        }
        assertEq(assertError(linkAny(any)({ imports: [], functions: [], exports: [] })), 'the program imports no Any')
        assertEq(assertError(linkAny(any)({
            imports: l0,
            defines: { name: 'T', types: [['cell', { variants: ['a'], carrier: 'i64' }]] },
            functions: [],
            exports: [],
        })), 'the program already defines T')
        assertEq(assertError(linkAny({
            imports: any.imports,
            functions: any.functions,
            exports: any.exports,
        })({
            imports: l0, functions: [], exports: [],
        })), 'Any has no defines')
        assertEq(assertError(linkAny({ ...any, imports: [] })({
            imports: l0, functions: [], exports: [],
        })), 'Any imports no Ref')
        // only an Any that holds arrays takes a program that builds them, whose Arrays and Containers' reads of an
        // array it answers; an Any that holds none leaves Containers' calls as they are
        const arraysImport = /** @type {const} */ (['Arrays', arraysIface])
        assertEq(assertError(linkAny(any)({ imports: [...l0, arraysImport], functions: [], exports: [] })), 'the program imports Arrays, and Any holds no arrays')
        const holding = {
            ...any,
            functions: [...any.functions, ...['array_begin', 'length', 'item', 'push_all', 'find', 'key', 'join'].map(k => /** @type {const} */ ([k, fn([], f64, lit(f64c, 3))]))],
            exports: [...any.exports, 'array_begin', 'length', 'item', 'push_all', 'find', 'key', 'join'],
        }
        const reads = fn([], f64, add(call('Arrays', 'array_begin', []), add(call('Containers', 'length', []), add(call('Containers', 'find', []), add(call('Containers', 'join', []), call('Containers', 'begin_array', []))))))
        const redirected = assertOk(linkAny(holding)({ imports: [...l0, arraysImport], functions: [['f', reads]], exports: ['f'] }))
        assertEq(redirected.imports.map(([k]) => k).includes('Arrays'), false)
        assertStructurallySame(redirected.functions[0][1].body,
            add(call('self', 'any.array_begin', []), add(call('self', 'any.length', []), add(call('self', 'any.find', []), add(call('self', 'any.join', []), call('Containers', 'begin_array', []))))))
        // a native row that Any answers, a bigint row, is Any's, and one that it does not answer stays the import
        const rows = fn([], f64, add(call('Native', 'bigintAdd', []), call('Native', 'bigintToString', [])))
        const withRow = /** @type {const} */ ({ ...holding, functions: [...holding.functions, /** @type {const} */ (['bigintAdd', fn([], f64, lit(f64c, 3))])], exports: [...holding.exports, 'bigintAdd'] })
        assertStructurallySame(assertOk(linkAny(withRow)({ imports: l0, functions: [['f', rows]], exports: ['f'] })).functions[0][1].body,
            add(call('self', 'any.bigintAdd', []), call('Native', 'bigintToString', [])))
        // BigInt's `length` is Any's `bigint_length` where Any answers it, and stays the import where it does not
        const lengths = fn([], f64, add(call('BigInt', 'length', []), call('BigInt', 'other', [])))
        const withLength = /** @type {const} */ ({ ...holding, functions: [...holding.functions, /** @type {const} */ (['bigint_length', fn([], f64, lit(f64c, 3))])], exports: [...holding.exports, 'bigint_length'] })
        assertStructurallySame(assertOk(linkAny(withLength)({ imports: l0, functions: [['f', lengths]], exports: ['f'] })).functions[0][1].body,
            add(call('self', 'any.bigint_length', []), call('BigInt', 'other', [])))
        assertStructurallySame(assertOk(linkAny(holding)({ imports: l0, functions: [['f', lengths]], exports: ['f'] })).functions[0][1].body, lengths.body)
        // where Any holds function values, Functions' functions but `throw` are Any's, its `length` Any's
        // `function_length`, and a function that crosses into NaNVM is the copy that Any's `nanvm_function` answers
        const fnUse = fn([['f', func]], func, f => let_('n', call('Functions', 'length', [f]), () => let_('t', call('Functions', 'text', [f]), () => f)))
        const linkedFns = assertOk(linkAny(withFunctions)({ imports: l0, functions: [['g', fnUse], ['h', fn([], f64, call_ref(codeOf('k'), []))], ['k', fn([], func, () => constant('self', 'c'))]], exports: ['g'] }))
        assertStructurallySame(linkedFns.functions[0][1].body,
            let_('n', call('self', 'any.function_length', [get('f')]), () => let_('t', call('self', 'any.text', [get('f')]), () => get('f'))))
        const crossedFns = assertOk(linkCrossing(linkedFns))
        assert(print({ imports: [], functions: crossedFns.functions, exports: [] }).includes('any.nanvm_function('))
        // a code that `call_ref` calls, and no `make_function` takes, is not wrapped
        assert(!crossedFns.functions.some(([k]) => k.startsWith('cross.code.')))
        // `make_function` of a code whose result crosses is `make_crossable` of the code and of its wrapper, which
        // NaNVM calls; of one whose result does not cross, it stays
        const makes = fn([], f64, add(
            call('self', 'any.make_function', [codeOf('crossing'), get('frame')]),
            add(call('self', 'any.make_function', [codeOf('plain'), get('frame')]),
                // a call that names no code of the module's own is no function made of one
                add(call('self', 'any.make_function', [get('c')]), call('self', 'any.make_function', [])))))
        const crossable = assertOk(linkCrossing({ ...linkedFns, functions: [
            ...linkedFns.functions,
            ['makes', makes],
            // a string result crosses, as an `any` one does
            ['crossing', fn([['self', func]], string, f => f)],
            ['plain', fn([['self', func]], f64, () => lit(f64c, 1))],
        ] }))
        assertStructurallySame(assertNotNullish(crossable.functions.find(([k]) => k === 'makes'))[1].body, add(
            call('self', 'any.make_crossable', [codeOf('crossing'), codeOf('cross.code.crossing'), get('frame')]),
            add(call('self', 'any.make_function', [codeOf('plain'), get('frame')]),
                add(call('self', 'any.make_function', [get('c')]), call('self', 'any.make_function', [])))))
        assertEq(crossable.functions.filter(([k]) => k.startsWith('cross.code.')).map(([k]) => k).join(), 'cross.code.crossing')
        // a code whose result is a function of the IR heap hands NaNVM its copy, which Any's `nanvm_function` answers
        const fnResult = assertOk(linkCrossing({ ...linkedFns, functions: [
            ...linkedFns.functions,
            ['makesFn', fn([], f64, call('self', 'any.make_function', [codeOf('fnResult'), get('frame')]))],
            ['fnResult', fn([['self', func]], func, f => f)],
        ] }))
        const fnResultCode = assertNotNullish(fnResult.functions.find(([k]) => k === 'cross.code.fnResult'))
        assert(print({ imports: [], functions: [fnResultCode], exports: [] }).includes('any.nanvm_function('))
        // where the code is an export too, its IR entry is the export itself: where Any holds arrays, an export's
        // result stays the IR's (no-Rust 7c1), so no export moves its body
        const exported = assertOk(linkCrossing({ ...linkedFns, functions: [
            ...linkedFns.functions,
            ['makes', makes],
            ['crossing', fn([['self', func]], string, f => f)],
            ['plain', fn([['self', func]], f64, () => lit(f64c, 1))],
        ], exports: [...linkedFns.exports, 'crossing'] }))
        const exportedMakes = assertNotNullish(exported.functions.find(([k]) => k === 'makes'))[1].body
        assertStructurallySame(exportedMakes[0] === 'op' ? exportedMakes[2][0] : exportedMakes,
            call('self', 'any.make_crossable', [codeOf('crossing'), codeOf('cross.code.crossing'), get('frame')]))
        // where Any holds arrays, a name of the program's own that looks like a linked one of Any's is refused
        assertEq(assertError(linkAny(holding)({ imports: [...l0, arraysImport], functions: [['f', reads], ['any.foo', reads]], exports: ['f'] })),
            "any.foo is named as Any's linked functions are, which a program may not be where Any holds arrays")
        assertEq(assertError(linkAny(holding)({ imports: l0, constants: [['any.c', { type: f64, value: lit(f64c, 1) }]], functions: [], exports: [] })),
            "any.c is named as Any's linked functions are, which a program may not be where Any holds arrays")
        const nanvmReads = fn([], f64, add(call('Containers', 'length', []), call('Containers', 'find', [])))
        const kept = assertOk(linkAny(any)({ imports: l0, functions: [['f', nanvmReads]], exports: ['f'] }))
        assertStructurallySame(kept.functions[0][1].body, nanvmReads.body)
        // A type with no hooks covers the undefined branches of kind/dup/drop.
        assertOk(linkAny({
            ...any,
            defines: {
                name: 'Any',
                types: [['any', { variants: ['undefined'], carrier: 'i64', copy: ['undefined'] }]],
            },
            functions: [['from_f64', fn([], f64, lit(f64c, 1))]],
        })({
            imports: l0,
            functions: [['f', fn([], f64, call('Any', 'from_f64', []))]],
            exports: ['f'],
        }))
        // Hooks always link; from_f64 links because the program calls it; keep stays out.
        /** @type {Module} */
        const program = {
            imports: l0,
            constants: [['#c0', { type: f64, value: constant('Any', 'undefined') }]],
            functions: [
                ['f', fn([], f64, call('Any', 'from_f64', [constant('self', '#c0')]))],
                // A program `kind` called as self stays the program's, not any.kind.
                ['kind', fn([], f64, lit(f64c, 3))],
                ['g', fn([], f64, call('self', 'kind', []))],
            ],
            exports: ['f', 'kind', 'g'],
        }
        const linked = assertOk(linkAny(any)(program))
        assertStructurallySame(linked.imports, [ref, ...l0.slice(1)])
        assertStructurallySame(linked.defines, {
            name: 'Any',
            types: [['any', {
                variants: ['undefined', 'number'],
                kind: 'any.kind',
                carrier: 'i64',
                dup: 'any.dup',
                drop: 'any.drop',
                copy: ['undefined', 'number'],
            }]],
        })
        assertStructurallySame(linked.constants, [
            ['any.undefined', { type: f64, value: lit(f64c, 0) }],
            ['#c0', { type: f64, value: constant('self', 'any.undefined') }],
        ])
        assertStructurallySame(linked.functions, [
            ['f', fn([], f64, call('self', 'any.from_f64', [constant('self', '#c0')]))],
            ['kind', fn([], f64, lit(f64c, 3))],
            ['g', fn([], f64, call('self', 'kind', []))],
            ['any.isRef', fn([], f64, lit(f64c, 0))],
            ['any.dup', fn([], f64, call('self', 'any.isRef', []))],
            ['any.drop', fn([], f64, call('self', 'any.isRef', []))],
            ['any.kind', fn([], f64, call('self', 'any.isRef', []))],
            ['any.from_f64', fn([], f64, lit(f64c, 1))],
        ])
        assertStructurallySame(linked.exports, ['f', 'kind', 'g'])
        // A linked name that the program already holds is refused.
        assertEq(assertError(linkAny(any)({
            imports: l0,
            functions: [['any.kind', fn([], f64, lit(f64c, 0))]],
            exports: ['any.kind'],
        })), 'any.kind is already a function or constant of the program')
        // everyKind on Any is reached when the program calls it, so each rewrite case runs.
        assertOk(linkAny(any)({
            imports: l0,
            functions: [['f', fn([], f64, call('Any', 'all', []))]],
            exports: ['f'],
        }))
        // A function value of Any's own takes its linked name, and the function it names
        // is linked, even when the program has a function of the same short name.
        assertStructurallySame(assertOk(linkAny({
            ...any,
            functions: [...any.functions, ['helper', fn([], f64, lit(f64c, 7))], ['viaRef', fn([], f64, call_ref(codeOf('helper'), []))]],
        })({
            imports: l0,
            functions: [['f', fn([], f64, call('Any', 'viaRef', []))], ['helper', fn([], f64, lit(f64c, 99))]],
            exports: ['f'],
        })).functions.filter(([k]) => k === 'any.viaRef' || k === 'any.helper' || k === 'helper'), [
            ['helper', fn([], f64, lit(f64c, 99))],
            ['any.helper', fn([], f64, lit(f64c, 7))],
            ['any.viaRef', fn([], f64, call_ref(codeOf('any.helper'), []))],
        ])
        // A function value in a program's body stays the program's own.
        assertStructurallySame(assertOk(linkAny(any)({
            imports: l0,
            functions: [['kind', fn([], f64, lit(f64c, 3))], ['f', fn([], f64, call_ref(codeOf('kind'), []))]],
            exports: ['f'],
        })).functions.find(([k]) => k === 'f')?.[1].body, call_ref(codeOf('kind'), []))
        // A program that already imports Ref keeps that import (minus Any).
        assertStructurallySame(assertOk(linkAny(any)({
            imports: [ref, ...l0],
            functions: [['f', fn([], f64, call('Any', 'from_f64', []))]],
            exports: ['f'],
        })).imports, [ref, ...l0.slice(1)])
        // Any without constants still links.
        assertOk(linkAny({
            imports: any.imports,
            defines: {
                name: 'Any',
                types: [['any', {
                    variants: ['undefined', 'number'],
                    kind: 'kind',
                    carrier: 'i64',
                    dup: 'dup',
                    drop: 'drop',
                    copy: ['undefined', 'number'],
                }]],
            },
            functions: [['from_f64', fn([], f64, lit(f64c, 1))]],
            exports: ['from_f64'],
        })({
            imports: l0,
            functions: [['f', fn([], f64, call('Any', 'from_f64', []))]],
            exports: ['f'],
        }))
    },
    linkString: () => {
        assertEq(linkedStringName('length'), 'string.length')
        // Needs a post-linkAny program that defines Any and imports String.
        assertEq(assertError(linkString(stringModule)({
            imports: l0,
            functions: [],
            exports: [],
        })), 'the program does not define Any')
        /** @type {Module} */
        const anyStub = {
            imports: [ref],
            defines: {
                name: 'Any',
                types: [['any', {
                    variants: ['string'],
                    kind: 'kind',
                    carrier: 'i64',
                    dup: 'dup',
                    drop: 'drop',
                    copy: [],
                }]],
            },
            functions: [
                ['isRef', fn([], f64, lit(f64c, 0))],
                ['dup', fn([], f64, lit(f64c, 0))],
                ['drop', fn([], f64, lit(f64c, 0))],
                ['kind', fn([], f64, lit(f64c, 0))],
            ],
            exports: ['kind'],
        }
        const withAny = assertOk(linkAny(anyStub)({
            imports: l0,
            // A constant that calls String.length covers rewriteProgram on constants.
            constants: [['#len', {
                type: u(31),
                value: call('String', 'length', [constant('String', 'empty')]),
            }]],
            functions: [
                ['f', fn([['s', string]], u(31), s => call('String', 'length', [s]))],
                ['g', fn([['s', string], ['i', u(31)]], u(16), (s, i) => call('String', 'unit', [s, i]))],
            ],
            exports: ['f', 'g'],
        }))
        const linked = assertOk(linkString(stringModule)(withAny))
        assert(linked.imports.find(([k]) => k === 'String') !== undefined)
        assertStructurallySame(linked.functions.find(([k]) => k === 'f')?.[1].body, call('self', 'string.length', [get('s')]))
        assertStructurallySame(linked.functions.find(([k]) => k === 'g')?.[1].body, call('self', 'string.unit', [get('s'), get('i')]))
        assertStructurallySame(linked.constants?.find(([k]) => k === '#len')?.[1].value,
            call('self', 'string.length', [constant('String', 'empty')]))
        assert(linked.functions.find(([k]) => k === 'string.length') !== undefined)
        assert(linked.functions.find(([k]) => k === 'string.unit') !== undefined)
        // A3: IR unit exports CodeUnit; linkString opens to L0's u(16).
        assertStructurallySame(stringModule.functions.find(([k]) => k === 'unit')?.[1].result, codeUnit)
        const linkedUnit = assertNotNullish(linked.functions.find(([k]) => k === 'string.unit'))[1]
        assertStructurallySame(linkedUnit.result, u(16))
        assertEq(linkedUnit.extractsCodeUnits, true)
        assert(linkedUnit.body[0] === 'op' && linkedUnit.body[1] === 'as')
        const opened = /** @type {readonly Term[]} */ (linkedUnit.body[2])
        assertEq(opened.length, 1)
        assertStructurallySame(linkedUnit.body, as(u(16), opened[0]))
        const stringDefines = stringModule.defines
        assert(stringDefines !== undefined)
        const programDefines = withAny.defines
        assert(programDefines !== undefined)
        // Long-miss String.length inside the linked body stays an import (rewriteImports false).
        assertStructurallySame(
            assertOk(linkString({
                imports: stringModule.imports,
                defines: stringDefines,
                functions: [['length', fn([['s', string]], u(31), s => call('String', 'length', [s]))]],
                exports: ['length'],
            })(withAny)).functions.find(([k]) => k === 'string.length')?.[1].body,
            call('String', 'length', [get('s')]),
        )
        // everyKind on the String stub covers each case of the walker; name('#c0')
        // is an own function so constant('self', own) renames under rewriteOwn.
        assertOk(linkString({
            imports: stringModule.imports,
            defines: stringDefines,
            functions: [
                ['length', fn([], f64, everyKind(k => k === '#c0' ? 'unit' : k))],
                ['unit', fn([], f64, lit(f64c, 0))],
                ['add', fn([], f64, lit(f64c, 0))],
            ],
            exports: ['length'],
        })({
            imports: withAny.imports,
            defines: programDefines,
            functions: [['f', fn([], f64, call('String', 'length', []))]],
            exports: ['f'],
        }))
        // A function value of String's own takes its linked name, and the function it names is linked.
        assertStructurallySame(assertOk(linkString({
            imports: stringModule.imports,
            defines: stringDefines,
            functions: [
                ['helper', fn([], f64, lit(f64c, 7))],
                ['length', fn([], f64, call_ref(codeOf('helper'), []))],
            ],
            exports: ['length'],
        })({
            imports: withAny.imports,
            defines: programDefines,
            functions: [['f', fn([], f64, call('String', 'length', []))], ['helper', fn([], f64, lit(f64c, 99))]],
            exports: ['f'],
        })).functions.filter(([k]) => k.startsWith('string.') || k === 'helper'), [
            ['helper', fn([], f64, lit(f64c, 99))],
            ['string.helper', fn([], f64, lit(f64c, 7))],
            ['string.length', fn([], f64, call_ref(codeOf('string.helper'), []))],
        ])
        // A function value in a program's body stays the program's own.
        assertStructurallySame(assertOk(linkString(stringModule)({
            ...withAny,
            functions: [...withAny.functions, ['h', fn([], f64, call_ref(codeOf('f'), []))]],
        })).functions.find(([k]) => k === 'h')?.[1].body, call_ref(codeOf('f'), []))
        assertEq(assertError(linkString(stringModule)({
            ...withAny,
            imports: withAny.imports.filter(([k]) => k !== 'String'),
        })), 'the program imports no String')
        assertEq(assertError(linkString(stringModule)({
            ...withAny,
            functions: [
                ...withAny.functions,
                ['string.length', fn([], f64, lit(f64c, 0))],
            ],
        })), 'string.length is already a function or constant of the program')
        assertEq(assertError(linkString(stringModule)({
            ...withAny,
            constants: [
                ...(withAny.constants ?? []),
                ['string.unit', { type: f64, value: lit(f64c, 0) }],
            ],
        })), 'string.unit is already a function or constant of the program')
        // Heap String also redirects concat/substring and adds Memory/Units.
        // Plain Any (no Heap) with a heap String is refused: bodies would call
        // Heap.alloc with no import. Hook shape is not inspected — callers
        // pass linkAny(withHeap) by construction.
        assertEq(assertError(linkString(stringWithHeap)(withAny)), 'the program imports no Heap')
        const withHeapAny = assertOk(linkAny(anyWithHeap)({
            imports: l0,
            functions: [
                ['join', fn([['a', string], ['b', string]], string, (a, b) => call('String', 'concat', [a, b]))],
                ['part', fn([['s', string], ['i', u(31)], ['j', u(31)]], string, (s, i, j) => call('String', 'substring', [s, i, j]))],
            ],
            exports: ['join', 'part'],
        }))
        assert(withHeapAny.imports.find(([k]) => k === 'Heap') !== undefined)
        const heapLinked = assertOk(linkString(stringWithHeap)(withHeapAny))
        assertStructurallySame(heapLinked.functions.find(([k]) => k === 'join')?.[1].body,
            call('self', 'string.concat', [get('a'), get('b')]))
        assertStructurallySame(heapLinked.functions.find(([k]) => k === 'part')?.[1].body,
            call('self', 'string.substring', [get('s'), get('i'), get('j')]))
        assert(heapLinked.functions.find(([k]) => k === 'string.concat') !== undefined)
        assert(heapLinked.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(heapLinked.imports.find(([k]) => k === 'Units') !== undefined)
        // Memory/Units come from the String module, not a different canonical entry.
        assertStructurallySame(heapLinked.imports.find(([k]) => k === 'Memory'),
            stringWithHeap.imports.find(([k]) => k === 'Memory'))
        assertStructurallySame(heapLinked.imports.find(([k]) => k === 'Units'),
            stringWithHeap.imports.find(([k]) => k === 'Units'))
        // An alternate String Memory ABI is kept when the program has none.
        const altMemory = /** @type {const} */ (['Memory', { ...memory[1], abi: 'test:alt-memory' }])
        const altLinked = assertOk(linkString({
            ...stringWithHeap,
            imports: stringWithHeap.imports.map(i => i[0] === 'Memory' ? altMemory : i),
        })(withHeapAny))
        assertEq(altLinked.imports.find(([k]) => k === 'Memory')?.[1].abi, 'test:alt-memory')
        // Short-only String needs neither Memory nor Units; a program that
        // already imports them for its own calls keeps those imports.
        const withMemory = assertOk(linkString(stringModule)({
            ...withAny,
            imports: [memory, units, ...withAny.imports],
        }))
        assert(withMemory.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(withMemory.imports.find(([k]) => k === 'Units') !== undefined)
        // A helper the String module imports (besides Memory/Units) is carried too.
        /** @type {Module['imports'][number]} */
        const stringMetrics = ['Metrics', { abi: 'test:string-metrics', types: [], functions: [
            ['note', { params: [], result: f64 }],
        ] }]
        const withStringMetrics = assertOk(linkString({
            ...stringWithHeap,
            imports: [...stringWithHeap.imports, stringMetrics],
            functions: stringWithHeap.functions.map(([k, f]) => k === 'concat'
                ? /** @type {const} */ ([k, { ...f, body: let_('ignored', call('Metrics', 'note', []), () => f.body) }])
                : /** @type {const} */ ([k, f])),
        })(withHeapAny))
        assertStructurallySame(withStringMetrics.imports.find(([k]) => k === 'Metrics'), stringMetrics)
        assertOk(checkPlain(withStringMetrics))
    },
    // L3 (host-boundary-inventory.md D10 c): each export but the host-only ones brackets its body with the Heap's
    // `enter` and `leave`, and a call inside the program names the body, which enters nothing.
    linkBrackets: () => {
        const program = assertOk(linkAny(anyWithHeap)({
            imports: [['Heap', heapIface], memory, ...l0],
            functions: [
                ['one', fn([], f64, lit(f64c, 1))],
                ['two', fn([], f64, () => call('self', 'one', []))],
            ],
            exports: ['one', 'two'],
        }))
        // no Heap linked: nothing to bracket
        assertStructurallySame(assertOk(linkBrackets(program)), program)
        const linked = assertOk(linkCrossing(assertOk(linkHeap(releaseHeap)(program))))
        const bracketed = assertOk(linkBrackets(linked))
        assertStructurallySame(bracketed.exports, linked.exports)
        /** The function `name` of the bracketed program. @type {(name: string) => import('../../types.ts').Fn} */
        const at = name => assertNotNullish(bracketed.functions.find(([k]) => k === name))[1]
        assertEq(uses(at('one').body).join(), `${linkedHeapName('enter')},${bracketBodyName('one')},${linkedHeapName('leave')}`)
        assertEq(uses(at(bracketBodyName('two')).body).join(), bracketBodyName('one'))
        // the host's own exports of the Heap and of Any enter nothing
        for (const k of [...linkedHeapHostNames, ...linkedAnyHostNames].filter(k => bracketed.exports.includes(k))) {
            assert(bracketed.functions.find(([j]) => j === bracketBodyName(k)) === undefined)
        }
        assertOk(checkPlain(bracketed))
        assertEq(assertError(linkBrackets({ ...linked, functions: [...linked.functions, [bracketBodyName('one'), fn([], f64, lit(f64c, 2))]] })),
            `${bracketBodyName('one')} is already a function or constant of the program`)
        // each code that the program hands the host as a function's entry gets a bracketed entry: Any's
        // `make_crossable` takes it as its entry, Any's `make_function` becomes `make_crossable` of the code and of it,
        // and L0's `Functions.make_function` takes it in the code's place
        const c = fn([['x', f64]], f64, x => x)
        const frame = lit(f64c, 0)
        const makers = /** @type {const} */ ([
            ['c', c],
            ['any.make_crossable', fn([], f64, lit(f64c, 0))],
            ['m1', fn([], f64, () => call('self', 'any.make_crossable', [codeOf('c'), codeOf('c'), frame]))],
            ['m2', fn([], f64, () => call('self', 'any.make_function', [codeOf('c'), frame]))],
            ['m3', fn([], f64, () => call('Functions', 'make_function', [codeOf('c'), frame]))],
        ])
        const made = assertOk(linkBrackets({ ...linked, functions: [...linked.functions, ...makers],
            constants: [...linked.constants ?? [], ['#made', { type: f64, value: call('Functions', 'make_function', [codeOf('c'), frame]) }]] }))
        assertStructurallySame(assertNotNullish(made.constants?.find(([k]) => k === '#made'))[1].value,
            call('Functions', 'make_function', [codeOf(bracketCodeName('c')), frame]))
        // a program of no constants stays one
        const { constants: _, ...noConstants } = linked
        assertEq(assertOk(linkBrackets(noConstants)).constants?.length, 0)
        /** The body of the function `name` of `made`. @type {(name: string) => import('../../types.ts').Term} */
        const bodyOf = name => assertNotNullish(made.functions.find(([k]) => k === name))[1].body
        assertStructurallySame(bodyOf('m1'), call('self', 'any.make_crossable', [codeOf('c'), codeOf(bracketCodeName('c')), frame]))
        assertStructurallySame(bodyOf('m2'), call('self', 'any.make_crossable', [codeOf('c'), codeOf(bracketCodeName('c')), frame]))
        assertStructurallySame(bodyOf('m3'), call('Functions', 'make_function', [codeOf(bracketCodeName('c')), frame]))
        assertEq(uses(bodyOf(bracketCodeName('c'))).join(), `${linkedHeapName('enter')},c,${linkedHeapName('leave')}`)
        assertEq(made.functions.filter(([k]) => k.startsWith('bracket.code.')).map(([k]) => k).join(), bracketCodeName('c'))
        // Any's `make_function` of a code where no `make_crossable` is linked, and a code that is no function, are refused
        assertEq(assertError(linkBrackets({ ...linked, functions: [...linked.functions, makers[0], makers[3]] })),
            'any.make_function is linked, but no any.make_crossable')
        assertEq(assertError(linkBrackets({ ...linked, functions: [...linked.functions, ['m3', fn([], f64, () => call('Functions', 'make_function', [codeOf('nope'), frame]))]] })),
            'nope: a code that the host calls is no function of the program')
    },
    linkHeap: () => {
        assertEq(linkedHeapName('alloc'), 'heap.alloc')
        assertEq(assertError(linkHeap(releaseHeap)({
            imports: l0,
            functions: [],
            exports: [],
        })), 'the program does not define Any')
        const withHeapAny = assertOk(linkAny(anyWithHeap)({
            imports: l0,
            functions: [
                ['join', fn([['a', string], ['b', string]], string, (a, b) => call('String', 'concat', [a, b]))],
            ],
            exports: ['join'],
        }))
        assertEq(assertError(linkHeap(releaseHeap)({
            ...withHeapAny,
            imports: withHeapAny.imports.filter(([k]) => k !== 'Heap'),
        })), 'the program imports no Heap')
        const withString = assertOk(linkString(stringWithHeap)(withHeapAny))
        const linked = assertOk(linkHeap(releaseHeap)(withString))
        assert(linked.imports.find(([k]) => k === 'Heap') === undefined)
        assert(linked.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(linked.functions.find(([k]) => k === 'heap.alloc') !== undefined)
        assertEq(linked.functions.find(([k]) => k === 'heap.alloc')?.[1].counts, 'new')
        // `check` is linked whether or not the program reads a string, since a crossing's copy reads through it
        assert(linked.functions.find(([k]) => k === 'heap.check') !== undefined)
        const crossed = assertOk(linkCrossing(linked))
        assert(uses(assertNotNullish(crossed.functions.find(([k]) => k === 'join'))[1].body).includes('heap.check'))
        // taken retries through place, so counts:`new` on alloc does not break growth.
        assert(linked.functions.find(([k]) => k === 'heap.place') !== undefined)
        // Host `irHeap` needs enter/leave/note_throw/recover (and root ops) as WASM exports.
        assertStructurallySame(linked.exports.slice(withString.exports.length), linkedHeapHostNames)
        assertOk(checkPlain(linked))
        assert(linked.functions.find(([k]) => k === 'heap.dup') !== undefined)
        // Heap.alloc in the linked string body becomes self.heap.alloc.
        assert(uses(/** @type {NonNullable<ReturnType<typeof linked.functions.find>>} */ (
            linked.functions.find(([k]) => k === 'string.concat')
        )[1].body).includes('heap.alloc'))
        assertEq(assertError(linkHeap(releaseHeap)({
            ...withString,
            functions: [
                ...withString.functions,
                ['heap.alloc', fn([], f64, lit(f64c, 0))],
            ],
        })), 'heap.alloc is already a function or constant of the program')
        // Memory already present stays; a program that only reaches Heap.dup needs no alloc.
        const hooksOnly = assertOk(linkHeap(releaseHeap)(assertOk(linkAny(anyWithHeap)({
            imports: [['Heap', heapIface], memory, ...l0],
            functions: [['f', fn([], f64, lit(f64c, 1))]],
            exports: ['f'],
        }))))
        assert(hooksOnly.imports.find(([k]) => k === 'Heap') === undefined)
        assert(hooksOnly.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(hooksOnly.functions.find(([k]) => k === 'heap.dup') !== undefined)
        assert(hooksOnly.functions.find(([k]) => k === 'heap.alloc') === undefined)
        // A program `heap.alloc` kept when Heap.alloc is never reached must not
        // get counts:`new` (that mark is only for the linked arena allocator).
        const ownAlloc = assertOk(linkHeap(releaseHeap)(assertOk(linkAny(anyWithHeap)({
            imports: [['Heap', heapIface], memory, ...l0],
            functions: [
                ['f', fn([], f64, lit(f64c, 1))],
                ['heap.alloc', fn([], u(32), lit(u(32), 0n))],
            ],
            exports: ['f'],
        }))))
        assertEq(ownAlloc.functions.find(([k]) => k === 'heap.alloc')?.[1].counts, undefined)
        // Without Memory yet, linkHeap adds the arena's Memory import.
        const needsMemory = assertOk(linkHeap(releaseHeap)(withHeapAny))
        assert(needsMemory.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(withHeapAny.imports.find(([k]) => k === 'Memory') === undefined)
        // A helper the arena imports (besides Memory) is carried too.
        /** @type {Module['imports'][number]} */
        const metrics = ['Metrics', { abi: 'test:metrics', types: [], functions: [
            ['note', { params: [], result: f64 }],
        ] }]
        const withMetrics = assertOk(linkHeap({
            ...releaseHeap,
            imports: [...releaseHeap.imports, metrics],
            functions: releaseHeap.functions.map(([k, f]) => k === 'alloc'
                ? /** @type {const} */ ([k, { ...f, body: let_('ignored', call('Metrics', 'note', []), () => f.body) }])
                : /** @type {const} */ ([k, f])),
        })(withString))
        assertStructurallySame(withMetrics.imports.find(([k]) => k === 'Metrics'), metrics)
        assertOk(checkPlain(withMetrics))
        // checkedWithHeap reaches Heap.type_of; the release arena has none.
        const checked = assertOk(linkAny(checkedWithHeap)({
            imports: l0,
            functions: [['f', fn([], f64, lit(f64c, 1))]],
            exports: ['f'],
        }))
        assertEq(assertError(linkHeap(releaseHeap)(checked)), 'the Heap arena has no type_of')
        assertOk(checkPlain(assertOk(linkHeap(countedHeap)(checked))))
        // A constant named alloc does not satisfy a Heap.alloc call.
        /** @type {Module} */
        const allocConstOnly = {
            ...releaseHeap,
            functions: releaseHeap.functions.filter(([k]) => k !== 'alloc'),
            constants: [
                ...(releaseHeap.constants ?? []),
                /** @type {const} */ (['alloc', { type: u(32), value: lit(u(32), 0n) }]),
            ],
        }
        assertEq(assertError(linkHeap(allocConstOnly)(withString)), 'the Heap arena has no alloc')
        // An arena without `check`, which every link keeps for the crossing's copies, is refused even where the
        // program never calls Heap.check.
        const withoutCheck = { ...releaseHeap, functions: releaseHeap.functions.filter(([k]) => k !== 'check') }
        assertEq(assertError(linkHeap(withoutCheck)(withHeapAny)), 'the Heap arena has no check')
        // A Heap constant read is collected; the arena must define it.
        const readsState = assertOk(linkHeap(releaseHeap)({
            ...withHeapAny,
            functions: [
                ...withHeapAny.functions,
                ['at', fn([], u(32), () => constant('Heap', 'state'))],
            ],
            exports: [...withHeapAny.exports, 'at'],
        }))
        assert(readsState.constants?.find(([k]) => k === 'heap.state') !== undefined)
        // A program constant that reads Heap is walked the same way.
        const fromConst = assertOk(linkHeap(releaseHeap)({
            ...withHeapAny,
            constants: [['#at', { type: u(32), value: constant('Heap', 'state') }]],
        }))
        assert(fromConst.constants?.find(([k]) => k === 'heap.state') !== undefined)
        // linkAny always writes constants: []; a program with no constants key
        // still links (covers program.constants ?? []).
        const { constants: _progConsts, ...noProgConsts } = withHeapAny
        assertOk(linkHeap(releaseHeap)(noProgConsts))
        // Missing Heap constant on the arena (including when it has no constants).
        const wantsState = /** @type {Module} */ ({
            ...withHeapAny,
            functions: [
                ...withHeapAny.functions,
                ['at', fn([], u(32), () => constant('Heap', 'state'))],
            ],
            exports: [...withHeapAny.exports, 'at'],
        })
        assertEq(assertError(linkHeap({ ...releaseHeap, constants: [] })(wantsState)),
            'the Heap arena has no constant state')
        const { constants: _noConsts, ...arenaWithoutConsts } = releaseHeap
        assertEq(assertError(linkHeap(arenaWithoutConsts)(wantsState)),
            'the Heap arena has no constant state')
    },
    linkCrossing: () => {
        assertEq(linkedCrossingName('Containers', 'push'), 'cross.Containers.push')
        assertEq(assertError(linkCrossing({ imports: l0, functions: [], exports: [] })), 'the program does not define Any')
        /** @type {Module} */
        const anyStub = {
            imports: [ref],
            defines: {
                name: 'Any',
                types: [['any', {
                    variants: ['string', 'undefined', 'number'],
                    kind: 'kind',
                    carrier: 'i64',
                    dup: 'dup',
                    drop: 'drop',
                    copy: ['undefined'],
                }]],
            },
            functions: [
                ['isRef', fn([], f64, lit(f64c, 0))],
                ['dup', fn([], f64, lit(f64c, 0))],
                ['drop', fn([], f64, lit(f64c, 0))],
                ['kind', fn([], f64, lit(f64c, 0))],
            ],
            exports: ['kind'],
        }
        const withAny = assertOk(linkAny(anyStub)({
            imports: l0,
            functions: [
                // Owned: push's value crosses.
                ['pushIt', fn([['b', builder], own('v', any)], builder, (b, v) => call('Containers', 'push', [b, v]))],
                // Borrowed: find's key crosses.
                ['findIt', fn([['o', object], ['k', string]], i(32), (o, k) => call('Containers', 'find', [o, k]))],
                // A result that cannot hold a string stays unwrapped.
                ['len', fn([['s', string]], u(31), s => call('String', 'length', [s]))],
                // Flat string-bearing export and code index both wrap.
                ['text', fn([], string, () => lit(string, 'hi'))],
                // Export with a parameter: the result wrapper maps each param.
                ['echo', fn([own('v', string)], string, v => v)],
                // Not exported: only its code term is redirected, and the wrapper keeps its own name as the body.
                ['onlyCode', fn([own('v', string)], string, v => v)],
                // Not exported: only its code term is redirected.
                ['viaCode', fn([], string, () => call_ref(codeOf('text'), []))],
                // Code of a non-export with params.
                ['viaOnly', fn([own('v', string)], string, v => call_ref(codeOf('onlyCode'), [v]))],
                // An internal call of a moved export body is rewritten to cross.body.*.
                ['viaBody', fn([], string, () => call('self', 'text', []))],
                // A code that cannot hold a string is left alone.
                ['viaLen', fn([['s', string]], u(31), s => call_ref(codeOf('len'), [s]))],
                // A read of a constant: the rewrite's constant use returns null.
                ['readPush', fn([], builder, () => constant('self', '#push'))],
            ],
            constants: [
                // A constant that names a crossing import is rewritten too.
                ['#push', { type: builder, value: call('Containers', 'push', [
                    call('Containers', 'begin_array', [lit(u(31), 0n)]), lit(string, 'x'),
                ]) }],
            ],
            exports: ['pushIt', 'findIt', 'len', 'text', 'echo', 'viaBody'],
        }))
        const linked = assertOk(linkCrossing(withAny))
        assert(linked.imports.find(([k]) => k === 'Memory') !== undefined)
        assert(linked.imports.find(([k]) => k === 'Units') !== undefined)
        assertStructurallySame(linked.functions.find(([k]) => k === 'pushIt')?.[1].body,
            call('self', 'cross.Containers.push', [get('b'), get('v')]))
        assertStructurallySame(linked.functions.find(([k]) => k === 'findIt')?.[1].body,
            call('self', 'cross.Containers.find', [get('o'), get('k')]))
        // length cannot hold a string as its result, and String.length is not a crossing import.
        assertStructurallySame(linked.functions.find(([k]) => k === 'len')?.[1].body,
            call('String', 'length', [get('s')]))
        assert(linked.functions.find(([k]) => k === 'cross.Containers.push') !== undefined)
        assert(linked.functions.find(([k]) => k === 'cross.Containers.find') !== undefined)
        assertEq(linked.functions.find(([k]) => k === 'cross.Containers.push')?.[1].inline, 'always')
        assertEq(linked.functions.find(([k]) => k === 'cross.Containers.find')?.[1].inline, 'always')
        // Export text moves its body; the export wrapper is always-inlined.
        assert(linked.functions.find(([k]) => k === 'cross.body.text') !== undefined)
        assertEq(linked.functions.find(([k]) => k === 'text')?.[1].inline, 'always')
        // Code-index wrapper stays materialized so checkPlain accepts the redirected code.
        const codeWrap = linked.functions.find(([k]) => k === 'cross.code.text')
        assert(codeWrap !== undefined)
        assertEq(codeWrap?.[1].inline, undefined)
        assertStructurallySame(linked.functions.find(([k]) => k === 'viaCode')?.[1].body,
            call_ref(codeOf('cross.code.text'), []))
        // viaBody's call of the moved export points at the body, then its own result wraps.
        assertStructurallySame(linked.functions.find(([k]) => k === 'cross.body.viaBody')?.[1].body,
            call('self', 'cross.body.text', []))
        // Non-export code wrapper calls the original body by name.
        assert(linked.functions.find(([k]) => k === 'cross.code.onlyCode') !== undefined)
        assertStructurallySame(linked.functions.find(([k]) => k === 'viaOnly')?.[1].body,
            call_ref(codeOf('cross.code.onlyCode'), [get('v')]))
        // viaLen's code of len is left alone: len cannot hold a string.
        assertStructurallySame(linked.functions.find(([k]) => k === 'viaLen')?.[1].body,
            call_ref(codeOf('len'), [get('s')]))
        // The constant's push call is rewritten.
        assertStructurallySame(linked.constants?.find(([k]) => k === '#push')?.[1].value,
            call('self', 'cross.Containers.push', [
                call('Containers', 'begin_array', [lit(u(31), 0n)]), lit(string, 'x'),
            ]))
        // Wrapper locals stay fresh when params already use r / bits / p / len
        // (and their `0` forms, so freshOf walks past the first candidate).
        /** @type {import('../../types.ts').Module['functions'][number][1]['params']} */
        const clashParams = [
            own('r', string), ['r0', string],
            ['bits', string], ['bits0', string],
            ['p', string], ['p0', string],
            ['len', string], ['len0', string],
        ]
        const clashArgs = [
            get('r'), get('r0'), get('bits'), get('bits0'),
            get('p'), get('p0'), get('len'), get('len0'),
        ]
        const clash = assertOk(linkCrossing(assertOk(linkAny(anyModule)({
            imports: l0,
            functions: [
                ['clash', fn(clashParams, string, (r) => r)],
                ['viaClash', fn(clashParams, string, () => call_ref(codeOf('clash'), clashArgs))],
            ],
            exports: ['clash'],
        }))))
        assertOk(checkPlain(clash))
        // Export and code wrappers bind r1, not the parameter names r / r0.
        const clashExport = clash.functions.find(([k]) => k === 'clash')?.[1].body
        assert(clashExport?.[0] === 'let')
        assertEq(clashExport?.[1], 'r1')
        const clashCode = clash.functions.find(([k]) => k === 'cross.code.clash')?.[1].body
        assert(clashCode?.[0] === 'let')
        assertEq(clashCode?.[1], 'r1')
        assertStructurallySame(clash.functions.find(([k]) => k === 'viaClash')?.[1].body,
            call_ref(codeOf('cross.code.clash'), clashArgs))
        // A colliding wrapper name is refused.
        assertEq(assertError(linkCrossing({
            ...withAny,
            functions: [...withAny.functions, ['cross.Containers.push', fn([], never, () => trap('x'))]],
        })), 'cross.Containers.push is already a function or constant of the program')
        // A colliding constant name is refused the same way.
        assertEq(assertError(linkCrossing({
            ...withAny,
            constants: [...(withAny.constants ?? []), ['cross.Containers.push', { type: f64, value: lit(f64c, 0) }]],
        })), 'cross.Containers.push is already a function or constant of the program')
        // Two interfaces' functions of one name have a wrapper each.
        /** @type {(name: string) => readonly [string, import('../../types.ts').Interface]} */
        const sameIn = name => [name, { abi: `test:${name}`, types: [], functions: [['same', { params: [own('s', string)], result: f64 }]] }]
        const both = assertOk(linkCrossing({
            ...withAny,
            imports: [...withAny.imports, sameIn('A'), sameIn('B')],
            functions: [...withAny.functions,
                ['sameA', fn([own('s', string)], f64, s => call('A', 'same', [s]))],
                ['sameB', fn([own('s', string)], f64, s => call('B', 'same', [s]))],
            ],
        }))
        assertStructurallySame(both.functions.find(([k]) => k === 'sameA')?.[1].body, call('self', 'cross.A.same', [get('s')]))
        assertStructurallySame(both.functions.find(([k]) => k === 'sameB')?.[1].body, call('self', 'cross.B.same', [get('s')]))
        // An interface named `body` whose function wraps as an export's moved body would: refused.
        assertEq(assertError(linkCrossing({
            ...withAny,
            imports: [...withAny.imports, ['body', { abi: 'test:body', types: [], functions: [['text', { params: [own('s', string)], result: f64 }]] }]],
            functions: [...withAny.functions, ['viaText', fn([own('s', string)], f64, s => call('body', 'text', [s]))]],
        })), 'cross.body.text names two crossing wrappers')
        // A function of the program named as the linked Heap's `check`, with no Heap linked: refused.
        assertEq(assertError(linkCrossing({
            ...withAny,
            functions: [...withAny.functions, ['heap.check', fn([['b', u(64)]], u(64), b => b)]],
        })), 'heap.check is a function of the program, but no Heap is linked')
        // Nothing to wrap leaves the program alone.
        const { constants: _dropped, ...noConst } = withAny
        assertStructurallySame(assertOk(linkCrossing({
            ...noConst,
            functions: [['len', fn([['s', string]], u(31), s => call('String', 'length', [s]))]],
            exports: ['len'],
        })), {
            ...noConst,
            functions: [['len', fn([['s', string]], u(31), s => call('String', 'length', [s]))]],
            exports: ['len'],
        })
        // A result whose string sits in a product, in a product in a sum, is refused; one of no string is not.
        /** @type {(result: import('../../types.ts').Type) => Module} */
        const returning = result => ({
            ...noConst,
            functions: [['pair', fn([], result, () => trap('x'))]],
            exports: ['pair'],
        })
        assertEq(assertError(linkCrossing(returning(['product', [['n', f64], ['s', string]]]))),
            'pair: a result that holds a string in a product or a sum does not cross into NaNVM')
        assertEq(assertError(linkCrossing(returning(['sum', [['none', ['product', []]], ['some', ['product', [['s', any]]]]]]))),
            'pair: a result that holds a string in a product or a sum does not cross into NaNVM')
        assertOk(linkCrossing(returning(['product', [['n', f64], ['b', bool]]])))
        // A code read of such a function is refused too.
        assertEq(assertError(linkCrossing({
            ...noConst,
            functions: [
                ['pair', fn([], ['product', [['s', string]]], () => trap('x'))],
                ['viaPair', fn([], f64, () => let_('p', call_ref(codeOf('pair'), []), () => lit(f64c, 0)))],
            ],
            exports: ['viaPair'],
        })), 'pair: a result that holds a string in a product or a sum does not cross into NaNVM')
        // Memory and Units already present stay; an export name with no function is skipped.
        const withMem = assertOk(linkCrossing({
            ...withAny,
            imports: [memory, units, ...withAny.imports],
            exports: [...withAny.exports, 'missing'],
        }))
        assertEq(withMem.imports[0][0], 'Memory')
        assertEq(withMem.imports[1][0], 'Units')
        // Where Any holds arrays, which a linked `any.nanvm_copy` says, an array of the IR heap crosses as its NaNVM
        // copy where the type admits an array, and a string where it admits a string; Any's own functions keep their
        // calls, since they cross what they hand NaNVM themselves; an export's result stays the IR's (no-Rust 7c1).
        const array = only(any, 'array')
        const withArrays = assertOk(linkCrossing({
            ...withAny,
            functions: [
                ...withAny.functions.filter(([k]) => k === 'pushIt' || k.startsWith('any.')),
                ['lenIt', fn([['c', only(any, 'array', 'object')]], u(31), c => call('Containers', 'length', [c]))],
                ['arr', fn([], array, () => trap('x'))],
                ['any.nanvm_copy', fn([['b', u(64)]], array, () => trap('x'))],
                ['any.pushOwn', fn([['b', builder], own('v', any)], builder, (b, v) => call('Containers', 'push', [b, v]))],
            ],
            exports: ['pushIt', 'arr'],
        }))
        /** The calls that the body of `k` makes, by their names. @type {(k: string) => readonly string[]} */
        const callsOf = k => uses(assertNotNullish(withArrays.functions.find(([j]) => j === k))[1].body)
        assert(callsOf('cross.Containers.push').includes('any.nanvm_copy'))
        assert(callsOf('cross.Containers.length').includes('any.nanvm_copy'))
        assert(!callsOf('arr').includes('any.nanvm_copy'))
        assertStructurallySame(assertNotNullish(withArrays.functions.find(([k]) => k === 'arr'))[1].body, trap('x'))
        assertStructurallySame(assertNotNullish(withArrays.functions.find(([k]) => k === 'any.pushOwn'))[1].body,
            call('Containers', 'push', [get('b'), get('v')]))
        // Import-arg wrappers still cross short bigints (SHORT_BIGINT mask); never-cross is export-only.
        const shortMask = '9218868437227405313'
        assert(print({
            imports: [],
            functions: withArrays.functions.filter(([k]) => k === 'cross.Containers.push'),
            exports: [],
        }).includes(shortMask))
        // Containers.length takes an array or an object: it crosses where Any holds arrays alone
        assertStructurallySame(crossImports(l0, true).find(x => x.iface === 'Containers' && x.op === 'length')?.borrowed, [0])
        assertEq(crossImports(l0).find(x => x.iface === 'Containers' && x.op === 'length'), undefined)
        assertEq(crossImports([['Arrays', arraysIface]], true).length, 0)
        // A bigint export stays the IR's, long or short, where Any holds arrays (no-Rust 7c1).
        const big = only(any, 'bigint')
        const withBig = assertOk(linkCrossing({
            ...withAny,
            functions: [
                ...withAny.functions.filter(([k]) => k.startsWith('any.')),
                ['big', fn([], big, () => trap('x'))],
                ['any.nanvm_bigint', fn([['b', u(64)]], big, () => trap('x'))],
                ['any.nanvm_copy', fn([['b', u(64)]], array, () => trap('x'))],
            ],
            exports: ['big'],
        }))
        assertStructurallySame(assertNotNullish(withBig.functions.find(([k]) => k === 'big'))[1].body, trap('x'))
        assert(!withBig.functions.some(([k]) => k.startsWith('cross.body.')))
    },
    // The wrapped imports are read from the interfaces: each parameter that can hold a string, owned or borrowed; String's own are not.
    crossImports: () => {
        assertStructurallySame(
            crossImports([...l0, ['Native', native]]).map(({ iface, op, owned, borrowed }) => [`${iface}.${op}`, owned, borrowed]),
            [
                ['Containers.find', [], [1]],
                ['Containers.push', [1], []],
                ['Containers.push_property', [1, 2], []],
                ['Containers.join', [], [1]],
                ['Functions.make_function', [3], []],
                ['Functions.throw', [0], []],
                ['Native.stringToNumber', [], [0]],
                ['Native.stringToBigInt', [], [0]],
                ['Native.bigintLess', [], [0, 1]],
            ])
    },
    errorTable: () => {
        assertStructurallySame(assertOk(errorTable(fast("export const error = { a: 'TypeError: a', b: 'RangeError: b' }"))), [['a', 'TypeError: a'], ['b', 'RangeError: b']])
        assertEq(assertError(errorTable(fast('export const x = 1'))), 'the module exports no object literal error')
        assertEq(assertError(errorTable(fast("export const error = { a: 'a' }\nexport const other = 1"))), 'an error module exports error and nothing else')
        assertEq(assertError(errorTable(fast('export const error = { a: 1 }'))), 'an error that is not a string of a name is not in this slice')
        assertEq(assertError(errorTable(fast("export const error = { x: 'first', x: 'second' }"))), 'the error table names an error twice')
        assertEq(assertError(errorTable({ statements: [], exit: ['yield', []] })), 'a module that yields no object of exports has no error table')
    },
}
