/**
 * The proofs of containers in the IR heap ([containers.md](../../../doc/sasha-gil/ir/containers.md)):
 * a program, and any module lowered over a runtime, builds its own arrays in
 * the IR heap through Any's module that holds them (the `containers: false`
 * opt-out went in S2 of the post-step-7 plan). They stand apart from
 * [`program.proof.f.js`](./program.proof.f.js), which is near the size
 * that a file of the website may have.
 */

import { assert, assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { generate } from '../../types/array/module.f.js'
import { any } from '../l0/module.f.js'
import { f64, signature, u } from '../module.f.js'
import { print } from '../print/module.f.js'
import { linkAlone, lower } from './module.f.js'
import { programRuntime } from './stand_in.f.js'
import { runtime, sourceOf } from './testlib.f.js'

/** What the lowering makes of a module's text over the runtime `r`, with the signatures `signatures`. @type {(signatures: Parameters<typeof lower>[0], text: string, r: Parameters<typeof lower>[1]) => ReturnType<ReturnType<typeof lower>>} */
const over = (signatures, text, r) => {
    const { fast, imports } = assertOk(sourceOf(text))
    return lower(signatures, r)(fast, imports)
}

/** What closes the 100 literals of `deep`. */
const closing = generate(100, () => ' }').join('')

/** An object literal in an object literal, 100 deep, each with `leaf` in an array beside the next. @type {(leaf: string) => string} */
const deep = leaf => generate(100, () => `{ b: [${leaf}], a: `).join('') + leaf + closing

export const proof = {
    // A program builds its own arrays in the IR heap through Any's module that holds them, and its reads of an array
    // take one of either heap.
    containers: () => {
        const text = 'export const f = v => [v, ...v][0]'
        /** The names of the functions of the program `text` over the runtime `r`. @type {(r: Parameters<typeof lower>[1]) => readonly string[]} */
        const names = r => assertOk(over({}, text, r)).functions.map(([k]) => k)
        /**
         * Whether `f`'s body, which the bracket of its entry moves aside (no-Rust L3), calls `module.name`.
         *
         * @type {(r: Parameters<typeof lower>[1], module: string, name: string) => boolean}
         */
        const calls = (r, module, name) => {
            const m = assertOk(over({}, text, r))
            const f = m.functions.find(([k]) => k === 'bracket.body.f')
            return f !== undefined && print({ imports: [], functions: [f], exports: [] }).includes(`${module}.${name}(`)
        }
        const on = programRuntime
        assert(names(on).includes('any.array_begin'))
        assert(names(on).includes('any.array_append'))
        assert(names(on).includes('any.release_slots'))
        assert(!calls(on, 'Containers', 'begin_array'))
        assert(names({ l0: programRuntime.l0, native: programRuntime.native, arrays: programRuntime.arrays, l1: programRuntime.l1 }).includes('any.array_begin'))
        assert(assertOk(over({}, text, on)).imports.every(([k]) => k !== 'Arrays'))
        // the debug build's Any that holds arrays checks each IR block's type
        assert(names({ ...on, debug: true }).includes('heap.type_of'))
        // a call's arguments, which Functions.call takes, are an array of the IR heap
        const spreadCall = assertOk(over({}, 'export const f = (g, a) => g(...a, 2)', on))
        const body = spreadCall.functions.find(([k]) => k === 'bracket.body.f')
        assert(body !== undefined && !print({ imports: [], functions: [body], exports: [] }).includes('Containers.begin_array('))
        // an inlined filter builds its mask and its answer as the program's other arrays are
        const filtered = assertOk(over({}, 'export const f = a => a.filter(x => x === 1)', on)).functions
            .map(f => print({ imports: [], functions: [f], exports: [] }))
            .filter(t => t.includes('F0.pushed'))
        assert(filtered.length > 0 && filtered.every(t => t.includes('let F0.kp = any.array_push(') && !t.includes('Containers.push(')))
        // a module that is no program, L1 itself, builds IR arrays too (no-Rust 7d3; S2)
        /** @type {string} */
        const plainText = 'export const f = v => [v]'
        const plain = print(assertOk(over({ f: signature([['v', any]], any) }, plainText, runtime)))
        assert(plain.includes('Arrays.array_begin(') && !plain.includes('Containers.begin_array('))
    },
    // Outside a program, a literal of a value of `any` and a float is an object where it makes that value, and a record
    // where it only reads it.
    made: () => {
        const made = print(assertOk(over({ f: signature([['v', any]], any) }, 'export const f = v => ({ a: [v], b: 1 })', runtime)))
        assert(made.includes('Arrays.object_push('))
        const read = print(assertOk(over({ f: signature([['v', any]], f64) }, 'export const f = v => { const r = { a: v, b: 1 }; return r.b }', runtime)))
        assert(!read.includes('Arrays.object_push('))
    },
    // A program makes its function values in the IR heap by default, through Any's module that holds them: a
    // closure's frame is the IR heap's array, which its code reads through Any's `frame`. No code is wrapped or
    // bracketed for a copy of the host's (S2): the host calls a function of the IR heap through `any.host_call` and
    // reads its result as it is.
    functions: () => {
        const on = programRuntime
        /** @type {string} */
        const text = 'export const f = (y, g) => { const h = [x => x + y][0]; return [h(1), g(2, ...[3]), h.length, (() => 0).length] }'
        const m = assertOk(over({}, text, on))
        const all = print({ imports: [], functions: m.functions, exports: [] })
        assert(m.functions.some(([k]) => k === 'any.make_function'))
        // nothing calls L0's `make_function`: no function of the IR heap has a copy of the host's (S2)
        assert(!all.includes('Functions.make_function('))
        assert(all.includes('any.frame(#self, 0)'))
        assert(!m.functions.some(([k]) => k.startsWith('cross.') || k.startsWith('bracket.code.')))
        assert(!all.includes('any.nanvm_'))
        // the debug build's Any that holds function values checks each IR block's type
        assert(assertOk(over({}, text, { ...on, debug: true })).functions.some(([k]) => k === 'heap.type_of'))
    },
    // A module with no L1, which builds its containers in the IR heap too, links Any's module that holds them, the Heap
    // and String's heap path on its own to run (S2): it imports `Arrays` no longer, and defines `any.array_begin`.
    linkAlone: () => {
        const m = assertOk(over({ f: signature([['v', any]], any) }, 'export const f = v => [v]', runtime))
        assert(m.imports.some(([k]) => k === 'Arrays'))
        for (const options of [undefined, { debug: true }]) {
            const linked = assertOk(linkAlone(options)(m))
            assert(!linked.imports.some(([k]) => k === 'Arrays'))
            assert(linked.functions.some(([k]) => k === 'any.array_begin'))
        }
        // a module whose own function takes a linked name is refused, as a program is
        assertEq(assertError(linkAlone()({ ...m, functions: [...m.functions, ['heap.enter', m.functions[0][1]]] })),
            'heap.enter is already a function or constant of the program')
    },
    // D1 decides the literals of a module's constant as it does those of a function: a record that a field and an item
    // of an array share is one object, which both hold.
    constantRecords: () => {
        const m = assertOk(over({}, `const made = early => {
            const target = { kind: 'function', index: 0 }
            return { target, exit: ['return', target, early] }
        }
        const c = made(true)
        export const f = o => [c, o]`, programRuntime))
        const text = print({ imports: [], constants: m.constants ?? [], functions: [], exports: [] })
        assertEq(text.split('"kind"').length, 2)
        // one whose value no value of `any` boxes stays a record, which the array around it refuses
        assertEq(assertError(over({ f: signature([['a', u(32)]], any) }, 'export const f = a => [{ a }]', programRuntime)),
            'f: an item of an array is a value of any, and item 0 is { a: u(32) }')
        // so does a literal longer than a row
        assert(assertError(over({ f: signature([['a', u(32)]], any) }, `export const f = a => [{ a, ${generate(200, i => `k${i}: 1`).join(', ')} }]`, programRuntime))
            .startsWith('f: an item of an array is a value of any, and item 0 is { a: u(32), '))
        // with no D1, a record that a function reads is the object that its literal is
        assertOk(over({}, "const c = { kind: 'function', index: 0 }\nexport const f = o => [c, o]", { ...programRuntime, d1: false }))
        // what refuses a value that a constant holds refuses it, as in a function
        assertEq(assertError(over({}, 'const c = [{ a: (2n ** 2n).x }]\nexport const f = o => [c, o]', programRuntime)),
            'f: #c0: ** is not in this slice')
    },
    // A literal in a literal is lowered once at each level: twice at each would never end at this depth.
    deepObjects: () => {
        assertOk(over({}, `const c = ${deep('1')}\nexport const f = o => [c, o]`, programRuntime))
        assertOk(over({}, `export const f = o => (${deep('o')})`, programRuntime))
    },
}
