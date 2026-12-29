/**
 * Proofs of [how a program links L1](./module.f.js): the linked names, the
 * names that a term calls or reads, `link`, `linkAny`, `linkString`,
 * `linkHeap`, `linkBrackets`, `nameHost` and `errorTable`.
 *
 * @module
 *
 * @import { Block } from '../../../js/ast/types.ts'
 * @import { Fn, Module, Term } from '../../types.ts'
 */

import { generate } from '../../../types/array/module.f.js'
import { assert, assertEq, assertError, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { checkPlain } from '../../check/module.f.js'
import {
    add, as, block, bool, br, call, call_ref, codeOf, codeUnit, constant, f64, f64c, field, fn, get, lends, let_, lit, loop, make, match, only, signature, trap, true_, trunc_sat, u, unit, variant,
} from '../../module.f.js'
import { any, func, l0, memory, ref, string, units } from '../../l0/module.f.js'
import { checkedWithHeap, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { iface as arraysIface } from '../../runtime/containers/module.f.js'
import { withFunctions } from '../../runtime/functions/stock.f.js'
import { copied, counted as countedHeap, iface as heapIface, module as releaseHeap } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'
import { module as stringModule } from '../../runtime/string/ir.f.js'
import { sourceOf } from '../testlib.f.js'
import { holding, ledger } from '../../testlib.f.js'
import {
    bracketBodyName, bracketCodeName, errorTable, lendReads, link, linkAny, linkBrackets, linkHeap, linkString, linkedAnyHostNames, linkedAnyName, linkedHeapHostNames, linkedHeapName, linkedName, linkedStringName, nameHost, ownRoots, rootConstants, uses,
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

/** A function that reads each constant of `names`, as rooting looks for. @type {(...names: readonly string[]) => readonly (readonly [string, Fn])[]} */
const reader = (...names) => [['read', fn([], any, call('self', 'read', names.map(k => constant('self', k))))]]

/** A program of `count` constants that a function reads each. @type {(count: number) => Module} */
const readingOf = count => {
    const names = generate(count, j => `#c${j}`)
    return {
        imports: [l0[0], ['Arrays', arraysIface]],
        constants: names.map(k => [k, { type: any, value: get(k) }]),
        functions: [['read', fn([], any, call('self', 'read', names.map(k => constant('self', k))))]],
        exports: [],
    }
}

/** The constants of a program once {@link rootConstants} has run. @type {(m: Module) => readonly (readonly [string, Term])[]} */
const valuesOf = m => assertNotNullish(assertOk(rootConstants(m)).constants).map(([k, c]) => [k, c.value])

/** The array `j` that holds the constants `names` and the array before it. @type {(j: number, ...names: readonly string[]) => Term} */
const holderOf = (j, ...names) => call('Arrays', `array_of_${names.length + (j === 0 ? 0 : 1)}`,
    [...names, ...(j === 0 ? [] : [`#held${j - 1}`])].map(k => constant('self', k)))

/** A function of a value, which answers it. */
const same = fn([['a', any]], any, a => a)

/** The functions that lend in the program of `functions`, once its reads do. @type {(functions: Module['functions']) => string} */
const lending = functions => lendReads({ imports: l0, functions, exports: [] }).functions.flatMap(([k, f]) => f.lends === true ? [k] : []).join(' ')

/** L1's reads of a member, and two functions that are none. @type {Module['functions']} */
const reads = [['l1.get', same], ['l1.getOther', same], ['l1.at', same], ['f', same]]

export const proof = {
    linkedName: () => assertEq(linkedName('add'), 'l1.add'),
    linkedAnyName: () => assertEq(linkedAnyName('kind'), 'any.kind'),
    linkedAnyHostNames: () => assertEq(linkedAnyHostNames.join(' '), 'any.ir_object any.forget any.length any.host_kind any.host_units any.host_units_length any.host_raw_item any.host_raw_key any.host_string any.host_dup any.array_begin any.array_push any.array_seal any.object_begin any.object_push any.object_seal any.function_length any.host_frame_length any.host_frame_item any.big_alloc any.big_finish any.host_big_count any.host_big_sign any.host_big_limbs'),
    // A call of the module's own, a code of it and a read of its constant, at any depth; nothing of an interface.
    uses: () => assertEq(uses(everyKind(k => k)).join(), 'add,add,#c0'),
    link: () => {
        assertEq(assertError(link({ imports: l0, functions: [], exports: [] })({ imports: l0.slice(0, 1), functions: [], exports: [] })), 'L1 imports Any String BigInt Containers Functions, and the program Any')
        // a program's own `Arrays` need be no import of L1's (an L1 that builds NaNVM's arrays, until 7e)
        assertEq(assertOk(link({ imports: l0, functions: [], exports: [] })({ imports: [...l0, ['Arrays', arraysIface]], functions: [], exports: [] })).imports.length, l0.length + 1)
        // an L1 lowered over a runtime builds arrays of the IR heap, as the program does (no-Rust 7d3)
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
        })
        // A function of L1 and a constant of the same name: a call reaches what the function calls.
        /** @type {Module} */
        const twice = {
            imports: [],
            constants: [['f', { type: f64, value: lit(f64c, 5) }]],
            functions: [['f', fn([], f64, call('self', 'g', []))], ['g', fn([], f64, lit(f64c, 1))]],
            exports: [],
        }
        const { functions: both } = assertOk(link(twice)({ imports: [], functions: [['h', fn([], f64, call('self', 'l1.f', []))]], exports: ['h'] }))
        assertEq(both.map(([name]) => name).join(), 'h,l1.f,l1.g')
        // A program's own name that is a reached linked name is refused, as linkAny and linkString refuse one.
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
            functions: reader('#c0', '#c1', '#c2', '#c3', '#c4', '#c5'),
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
        // a constant that only another constant reads takes none: the constant that holds it does. Its value stays, as
        // it is and in its place, so `init` evaluates each constant in the order it did
        assertStructurallySame(assertOk(rootConstants({ ...program, functions: reader('#c1') })).constants,
            program.constants?.map(([k, c]) => [k, k === '#c1' ? { ...c, value: wrapped(k, c.value) } : c]))
        assertEq(assertError(rootConstants({ ...program, imports: [] })), 'the program imports no Any')
        // a program with no constants gets none
        assertStructurallySame(assertOk(rootConstants({ imports: program.imports, functions: [], exports: [] })).constants, [])
        // an array constant takes a root only where the program builds its arrays in the IR heap
        const arrayConstant = /** @type {const} */ (['#a', { type: only(any, 'array'), value: get('a') }])
        const arrays = { imports: program.imports, constants: [arrayConstant], functions: reader('#a', '#o', '#f'), exports: [] }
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
    // The Heap's table is small, so past `ownRoots` constants none takes a root of its own: arrays made after them, each of
    // which holds the one before it, hold them, and the last array takes the one root.
    rootConstantsPastTable: () => {
        // as many as may take a root each do, and there is no array
        const most = valuesOf(readingOf(ownRoots))
        assertEq(most.length, ownRoots)
        assert(most.every(([, v]) => v[0] === 'let'))
        // with more, each constant stays as it is, and the arrays follow them
        const count = ownRoots + 2
        const held = valuesOf(readingOf(count))
        assert(held.slice(0, count).every(([k, v]) => v[0] === 'get' && v[1] === k))
        const arrays = held.slice(count)
        /** `n` of the constants' names from the `k`th on. @type {(k: number, n: number) => readonly string[]} */
        const namesFrom = (k, n) => generate(n, j => `#c${k + j}`)
        const last = arrays.length - 1
        assertStructurallySame(arrays.slice(0, 2), [['#held0', holderOf(0, ...namesFrom(0, 7))], ['#held1', holderOf(1, ...namesFrom(7, 7))]])
        // 2,050 constants, seven to an array, leave six for the last
        assertStructurallySame(arrays[Number(last)], [`#held${last}`, let_(`root.#held${last}`, holderOf(last, ...namesFrom(count - 6, 6)),
            x => let_(`rooted.#held${last}`, call('Any', 'root_constant', [x]), () => x))])
        // each constant that a function reads is in one array
        assertStructurallySame(
            arrays.flatMap(([, v]) => uses(v)).filter(k => k.startsWith('#c')),
            generate(count, j => `#c${j}`))
        // a program that imports no Arrays has no array to hold them, so each takes a root
        const { imports, ...rest } = readingOf(count)
        const alone = valuesOf({ ...rest, imports: imports.slice(0, 1) })
        assertEq(alone.length, count)
        assert(alone.every(([, v]) => v[0] === 'let'))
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
        // A program whose view of Any encodes its literals is linked only with an Any that encodes them so: the
        // linked module is laid out by Any's own definition, and a program written for another layout is refused.
        const stock = assertNotNullish(assertNotNullish(anyWithHeap.defines).types[0][1].literal?.encoding)
        /** @type {(encoding: typeof stock) => Module} */
        const viewing = encoding => ({
            imports: l0.map(([k, x]) => k !== 'Any' ? [k, x] : [k, { ...x, types: x.types.map(([type, d]) => [type, { ...d, literal: { ...assertNotNullish(d.literal), encoding } }]) }]),
            functions: [],
            exports: [],
        })
        assertOk(linkAny(anyWithHeap)(viewing(stock)))
        assertOk(linkAny(anyWithHeap)(viewing({ ...stock, shortTags: [...stock.shortTags], block: { ...stock.block } })))
        const relaid = "the program's Any encodes the literals of any otherwise than the Any that it is linked with"
        for (const other of [
            { ...stock, block: { ...stock.block, unit: 1n } },
            { ...stock, block: { ...stock.block, length: 8n } },
            { ...stock, block: { ...stock.block, header: 8n } },
            { ...stock, staticTag: stock.staticTag + 8n },
            { ...stock, unitShift: stock.unitShift + 1n },
            { ...stock, shortTags: stock.shortTags.slice(0, 2) },
            { ...stock, shortTags: stock.shortTags.map((tag, k) => k === 1 ? tag + 1n : tag) },
        ]) {
            assertEq(assertError(linkAny(anyWithHeap)(viewing(other))), relaid)
        }
        // A program that declares the shapes of Any's words is linked with an Any that declares the same, in
        // whatever order and with `made` spelled or not where it is every owner; one that declares none is of any Any.
        const shapes = assertNotNullish(assertNotNullish(anyWithHeap.defines).types[0][1].shapes)
        /** @type {(declared: typeof shapes) => Module} */
        const shaped = declared => ({ imports: l0.map(([k, x]) => k !== 'Any' ? [k, x] : [k, { ...x, types: x.types.map(([type, d]) => [type, { ...d, shapes: declared }]) }]), functions: [], exports: [] })
        assertOk(linkAny(anyWithHeap)(shaped(shapes)))
        assertOk(linkAny(anyWithHeap)(shaped({ owners: shapes.owners, made: [...assertNotNullish(shapes.made).slice(1), assertNotNullish(shapes.made)[0]], free: [...shapes.free.slice(2), shapes.free[1], shapes.free[0]] })))
        assertOk(linkAny(anyWithHeap)(shaped({ ...shapes, free: [...shapes.free, shapes.free[0]] })))
        const reshaped = "the program's Any declares other shapes of any than the Any that it is linked with"
        const [[variant, mask, value]] = shapes.free
        for (const other of [
            { ...shapes, free: shapes.free.slice(1) },
            { ...shapes, free: [...shapes.free, /** @type {const} */ ([variant, mask | 1n, value | 1n])] },
            { ...shapes, free: [/** @type {const} */ (['number', mask, value]), ...shapes.free.slice(1)] },
            { ...shapes, made: assertNotNullish(shapes.made).slice(1) },
            { owners: shapes.owners, free: shapes.free },
            { ...shapes, owners: [...shapes.owners, assertNotNullish(shapes.made)[0]] },
        ]) {
            assertEq(assertError(linkAny(anyWithHeap)(shaped(other))), reshaped)
        }
        // an Any that declares none is no Any of a program that declares them
        assertEq(assertError(linkAny(any)(shaped(shapes))), reshaped)
        // an Any that encodes none is no Any of a program that reads an encoding
        assertEq(assertError(linkAny(any)(viewing(stock))), relaid)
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
        // where Any holds function values, Functions' functions but `throw` are Any's, and its `length` Any's
        // `function_length`
        const fnUse = fn([['f', func]], func, f => let_('n', call('Functions', 'length', [f]), () => let_('t', call('Functions', 'text', [f]), () => f)))
        const linkedFns = assertOk(linkAny(withFunctions)({ imports: l0, functions: [['g', fnUse], ['h', fn([], f64, call_ref(codeOf('k'), []))], ['k', fn([], func, () => constant('self', 'c'))]], exports: ['g'] }))
        assertStructurallySame(linkedFns.functions[0][1].body,
            let_('n', call('self', 'any.function_length', [get('f')]), () => let_('t', call('self', 'any.text', [get('f')]), () => get('f'))))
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
        // Heap String also redirects concat/substring and adds Memory.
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
        // Memory comes from the String module, not a different canonical entry.
        assertStructurallySame(heapLinked.imports.find(([k]) => k === 'Memory'),
            stringWithHeap.imports.find(([k]) => k === 'Memory'))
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
        const linked = assertOk(linkHeap(releaseHeap)(program))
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
        // each code that the program hands the host as the entry of a function of the host's gets a bracketed entry:
        // L0's `Functions.make_function` takes it in the code's place; Any's `make_function` makes a function of the IR
        // heap, which the host calls through `any.host_call`, so it stays as it is (S2)
        const c = fn([['x', f64]], f64, x => x)
        const frame = lit(f64c, 0)
        const makers = /** @type {const} */ ([
            ['c', c],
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
        assertStructurallySame(bodyOf('m2'), call('self', 'any.make_function', [codeOf('c'), frame]))
        assertStructurallySame(bodyOf('m3'), call('Functions', 'make_function', [codeOf(bracketCodeName('c')), frame]))
        assertEq(uses(bodyOf(bracketCodeName('c'))).join(), `${linkedHeapName('enter')},c,${linkedHeapName('leave')}`)
        assertEq(made.functions.filter(([k]) => k.startsWith('bracket.code.')).map(([k]) => k).join(), bracketCodeName('c'))
        // a code that is no function is refused
        assertEq(assertError(linkBrackets({ ...linked, functions: [...linked.functions, ['m3', fn([], f64, () => call('Functions', 'make_function', [codeOf('nope'), frame]))]] })),
            'nope: a code that the host calls is no function of the program')
        // the code of an export is its body's, and the host calls the export itself, which brackets it: no
        // `bracket.code.*` of it (Codex P2 on #4564)
        const exported = assertOk(linkBrackets({ ...linked, functions: [...linked.functions, ...makers], exports: [...linked.exports, 'c'] }))
        /** The body of the function `name` of `exported`. @type {(name: string) => import('../../types.ts').Term} */
        const exportedBody = name => assertNotNullish(exported.functions.find(([k]) => k === name))[1].body
        assertStructurallySame(exportedBody('m2'), call('self', 'any.make_function', [codeOf(bracketBodyName('c')), frame]))
        assertStructurallySame(exportedBody('m3'), call('Functions', 'make_function', [codeOf('c'), frame]))
        assertEq(exported.functions.filter(([k]) => k.startsWith('bracket.code.')).length, 0)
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
        // `check` is linked whether or not the program reads a string
        assert(linked.functions.find(([k]) => k === 'heap.check') !== undefined)
        // taken retries through place, so counts:`new` on alloc does not break growth.
        assert(linked.functions.find(([k]) => k === 'heap.place') !== undefined)
        // the host calls depth, recover_to, and the root ops; the brackets and park stay linked and unexported (C4)
        assertStructurallySame(linked.exports.slice(withString.exports.length), linkedHeapHostNames)
        for (const name of ['enter', 'leave', 'note_throw', 'recover', 'park']) {
            assert(linked.functions.find(([k]) => k === linkedHeapName(name)) !== undefined)
            assert(!linked.exports.includes(linkedHeapName(name)))
        }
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
        // An arena for a host that works in copies of the process has what the host calls exported, and no entry's brackets.
        const copying = assertOk(linkHeap(copied)(withString))
        const copies = ['copy_start', 'copy_size', 'copy_place'].map(linkedHeapName)
        assertStructurallySame(copying.exports.slice(withString.exports.length), [...linkedHeapHostNames, ...copies])
        assertStructurallySame(assertOk(linkBrackets(copying)).functions.filter(([k]) => copies.some(x => k === bracketBodyName(x))), [])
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
    // A linked program imports the host's names: `fjs:host`, and the function rows `fn_*`.
    nameHost: () => {
        const sig = signature([['b', u(64)]], u(64))
        const named = nameHost({
            imports: [
                ['Ref', { abi: 'fjs:l0', types: [], functions: [['dup_ref', sig], ['drop_ref', { params: [['b', u(64)]], result: unit }], ['same_ref', { params: [['a', u(64)], ['b', u(64)]], result: u(32) }], ['kind_ref', { params: [['b', u(64)]], result: u(32) }]] }],
                ['Functions', { abi: 'fjs:l0', types: [], functions: [['length', sig], ['text', sig], ['call', { params: [['f', u(64)], ['args', u(64)]], result: u(64) }]] }],
                ['Native', { abi: 'fjs:l1-native', types: [], functions: [['numberToString', sig], ['numberPower', signature([['a', f64], ['b', f64]], f64)]] }],
                ['Other', { abi: 'test:other', types: [], functions: [['row', sig]] }],
            ],
            constants: [['#c', { type: u(64), value: call('Ref', 'dup_ref', [constant('Functions', 'length')]) }]],
            functions: [
                ['dup', fn([['b', u(64)]], u(64), () => call('Ref', 'dup_ref', [get('b')]))],
                ['drop', fn([['b', u(64)]], unit, () => call('Ref', 'drop_ref', [get('b')]))],
                ['same', fn([['a', u(64)], ['b', u(64)]], u(32), () => call('Ref', 'same_ref', [get('a'), get('b')]))],
                ['kind', fn([['b', u(64)]], u(32), () => call('Ref', 'kind_ref', [get('b')]))],
                ['len', fn([['f', u(64)]], u(64), () => call('Functions', 'length', [get('f')]))],
                ['txt', fn([['f', u(64)]], u(64), () => call('Functions', 'text', [get('f')]))],
                ['go', fn([['f', u(64)], ['args', u(64)]], u(64), () => call('Functions', 'call', [get('f'), get('args')]))],
                ['pow', fn([['a', f64]], f64, a => call('Native', 'numberPower', [a, a]))],
                ['id', fn([['b', u(64)]], u(64), () => get('b'))],
            ],
            exports: [],
        })
        assertEq(named.imports.map(([k, i]) => `${k}:${i.abi}:${i.functions.map(([n]) => n).join(',')}`).join(' '),
            'Ref:fjs:host:fn_dup,fn_drop,fn_same,kind_ref Functions:fjs:host:fn_length,fn_text,fn_call Native:fjs:host:pow Other:test:other:row')
        assertEq(named.functions.map(([k, f]) => `${k}:${f.body[0] === 'call' ? `${f.body[1]}.${f.body[2]}` : f.body[0]}`).join(' '),
            'dup:Ref.fn_dup drop:Ref.fn_drop same:Ref.fn_same kind:Ref.kind_ref len:Functions.fn_length txt:Functions.fn_text go:Functions.fn_call pow:Native.pow id:get')
        assertEq(named.constants?.[0]?.[1].value[0] === 'call' ? `${named.constants[0][1].value[1]}.${named.constants[0][1].value[2]}` : '', 'Ref.fn_dup')
        const held = named.constants?.[0]?.[1].value
        assertEq(held?.[0] === 'call' && held[3][0]?.[0] === 'constant' ? `${held[3][0][1]}.${held[3][0][2]}` : '', 'Functions.fn_length')
        const bare = nameHost({
            imports: [['Memory', { abi: 'fjs:l0', instructions: true, types: [], functions: [] }]],
            functions: [['id', fn([['b', u(64)]], u(64), () => get('b'))]],
            exports: [],
        })
        assertEq(bare.imports[0]?.[1].abi, 'fjs:host')
        assertEq(bare.constants?.length, 0)
    },
    // L1's reads of a member lend where what they answer from lends, and each stays as it was over any other runtime.
    lendReads: () => {
        assertEq(lending([...reads, ['any.item', lends(same)]]), 'l1.get l1.getOther any.item')
        assertEq(lending([...reads, ['any.item', lends(same)], ['string.from_unit', lends(same)]]), 'l1.get l1.getOther any.item string.from_unit')
        // an owned item, an owned string of one unit, and no item linked
        assertEq(lending([...reads, ['any.item', same]]), '')
        assertEq(lending([...reads, ['any.item', lends(same)], ['string.from_unit', same]]), 'any.item')
        assertEq(lending(reads), '')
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
