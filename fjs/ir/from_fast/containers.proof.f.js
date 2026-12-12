/**
 * The proofs of `containers: true` ([containers.md](../../../doc/sasha-gil/ir/containers.md)):
 * a program builds its own arrays in the IR heap through Any's module that
 * holds them. They stand apart from
 * [`program.proof.f.js`](./program.proof.f.js), which is near the size
 * that a file of the website may have.
 */

import { assert, assertOk } from '../../asserts/module.f.js'
import { any } from '../l0/module.f.js'
import { signature } from '../module.f.js'
import { print } from '../print/module.f.js'
import { lower } from './module.f.js'
import { programRuntime } from './stand_in.f.js'
import { runtime, sourceOf } from './testlib.f.js'

/** What the lowering makes of a module's text over the runtime `r`, with the signatures `signatures`. @type {(signatures: Parameters<typeof lower>[0], text: string, r: Parameters<typeof lower>[1]) => ReturnType<ReturnType<typeof lower>>} */
const over = (signatures, text, r) => {
    const { fast, imports } = assertOk(sourceOf(text))
    return lower(signatures, r)(fast, imports)
}

export const proof = {
    // `containers: true`, the default, builds a program's own arrays in the IR heap through Any's module that holds
    // them, and its reads of an array take one of either heap; with `containers: false`, Containers builds them as
    // before.
    containers: () => {
        const text = 'export const f = v => [v, ...v][0]'
        /** The names of the functions of the program `text` over the runtime `r`. @type {(r: Parameters<typeof lower>[1]) => readonly string[]} */
        const names = r => assertOk(over({}, text, r)).functions.map(([k]) => k)
        /**
         * Whether `f`'s body, which the crossing moves aside, or else the bracket (an export's result stays the IR's
         * where Any holds arrays, no-Rust 7c1), calls `module.name`.
         *
         * @type {(r: Parameters<typeof lower>[1], module: string, name: string) => boolean}
         */
        const calls = (r, module, name) => {
            const m = assertOk(over({}, text, r))
            const f = m.functions.find(([k]) => k === 'cross.body.f') ?? m.functions.find(([k]) => k === 'bracket.body.f')
            return f !== undefined && print({ imports: [], functions: [f], exports: [] }).includes(`${module}.${name}(`)
        }
        const on = /** @type {const} */ ({ ...programRuntime, containers: true })
        assert(names(on).includes('any.array_begin'))
        assert(names(on).includes('any.array_append'))
        assert(names(on).includes('any.release_slots'))
        assert(!calls(on, 'Containers', 'begin_array'))
        assert(names({ l0: programRuntime.l0, native: programRuntime.native, l1: programRuntime.l1 }).includes('any.array_begin'))
        assert(!names(programRuntime).includes('any.array_begin'))
        assert(calls(programRuntime, 'Containers', 'begin_array'))
        assert(assertOk(over({}, text, on)).imports.every(([k]) => k !== 'Arrays'))
        // the debug build's Any that holds arrays checks each IR block's type
        assert(names({ ...on, debug: true }).includes('heap.type_of'))
        assert(names({ ...on, functions: false, debug: true }).includes('heap.type_of'))
        // with NaNVM's function values (`functions: false`), a call's arguments, which Functions.call takes, stay NaNVM's
        const nanvmFunctions = /** @type {const} */ ({ ...on, functions: false })
        const spreadCall = assertOk(over({}, 'export const f = (g, a) => g(...a, 2)', nanvmFunctions))
        const body = spreadCall.functions.find(([k]) => k === 'cross.body.f' || k === 'bracket.body.f')
        assert(body !== undefined && print({ imports: [], functions: [body], exports: [] }).includes('Containers.begin_array('))
        // and a closure's frame, which Functions.make_function takes, stays NaNVM's, while a lifted rest parameter is
        // built as the program's other arrays are
        const lifted = assertOk(over({}, 'export const f = y => (...xs) => [y, xs]', nanvmFunctions))
        /** The text of each function of `lifted` that includes `part`. @type {(part: string) => readonly string[]} */
        const fnsWith = part => lifted.functions
            .map(f => print({ imports: [], functions: [f], exports: [] }))
            .filter(t => t.includes(part))
        const makers = fnsWith('Functions.make_function(code(')
        assert(makers.length > 0 && makers.every(t => t.includes('Containers.begin_array(') && !t.includes('array_begin(')))
        assert(fnsWith('item(#args, R.k)').some(t => t.includes('let R.pushed = any.array_push(')))
        // an inlined filter builds its mask and its answer as the program's other arrays are
        const filtered = assertOk(over({}, 'export const f = a => a.filter(x => x === 1)', on)).functions
            .map(f => print({ imports: [], functions: [f], exports: [] }))
            .filter(t => t.includes('F0.pushed'))
        assert(filtered.length > 0 && filtered.every(t => t.includes('let F0.kp = any.array_push(') && !t.includes('Containers.push(')))
        // a module that is no program, L1 itself, builds IR arrays only with `containers: true` (no-Rust 7d3)
        /** @type {string} */
        const plainText = 'export const f = v => [v]'
        const plain = assertOk(over({ f: signature([['v', any]], any) }, plainText, runtime))
        assert(print(plain).includes('Containers.begin_array('))
        const plainOn = print(assertOk(over({ f: signature([['v', any]], any) }, plainText, { ...runtime, containers: true })))
        assert(plainOn.includes('Arrays.array_begin(') && !plainOn.includes('Containers.begin_array('))
    },
    // A program makes its function values in the IR heap by default, through Any's module that holds them: a
    // closure's frame is the IR heap's array, which its code reads through Any's `frame`. A function that crosses into
    // NaNVM is its copy, whose entry is the wrapper of its code. Without `containers`, or with `functions: false`, they
    // stay NaNVM's.
    functions: () => {
        const on = /** @type {const} */ ({ ...programRuntime, containers: true })
        /** @type {string} */
        const text = 'export const f = (y, g) => { const h = [x => x + y][0]; return [h(1), g(2, ...[3]), h.length, (() => 0).length] }'
        const m = assertOk(over({}, text, on))
        const all = print({ imports: [], functions: m.functions, exports: [] })
        assert(m.functions.some(([k]) => k === 'any.make_function'))
        // only Any's copy for NaNVM calls NaNVM's `make_function`
        const own = print({ imports: [], functions: m.functions.filter(([k]) => !k.startsWith('any.')), exports: [] })
        assert(!own.includes('Functions.make_function(') && all.includes('Functions.make_function('))
        assert(all.includes('any.frame(#self, 0)'))
        // `h`'s result may cross, so NaNVM calls its wrapper, and the function crosses as Any's copy of it
        assert(all.includes('any.make_crossable(code(') && m.functions.some(([k]) => k.startsWith('cross.code.')))
        assert(all.includes('any.nanvm_function('))
        // the debug build's Any that holds function values checks each IR block's type
        assert(assertOk(over({}, text, { ...on, debug: true })).functions.some(([k]) => k === 'heap.type_of'))
        const off = assertOk(over({}, text, { ...programRuntime, containers: false }))
        assert(!off.functions.some(([k]) => k === 'any.make_function'))
        const nanvm = assertOk(over({}, text, { ...on, functions: false }))
        assert(!nanvm.functions.some(([k]) => k === 'any.make_function'))
    },
}
