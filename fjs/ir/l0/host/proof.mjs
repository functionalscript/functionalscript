/**
 * Host proof of the loader: a program is instantiated with the contract
 * imports, `fn_same` among them, and the debug check `kind_ref`, and a
 * module that imports `frame` or `fjs:l1-native` fails to instantiate.
 * A value that a module constant throws while `init` runs is what the
 * loader throws.
 * The contract host answers only those rows, so a module that imports an
 * L0 view row fails to instantiate on it, which the test host loads.
 * Instantiation is the boundary: a FunctionalScript proof cannot make a
 * WebAssembly instance.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { readL1 } from '../../from_fast/bundle/module.mjs'
import { errorTable } from '../../from_fast/link/module.f.js'
import { lower } from '../../from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../from_fast/testlib.f.js'
import { contractFactory, contractRows, jsHost } from '../../host/js/module.mjs'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { emit } from '../../wasm/module.f.js'
import { load, loadProgram } from './load.mjs'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/**
 * A module whose only import is the function `module.name`.
 *
 * @type {(module: string, name: string) => WebAssembly.Module}
 */
const importing = (module, name) => {
    const text = new TextEncoder()
    /** @type {(s: string) => readonly number[]} */
    const enc = s => { const b = text.encode(s); return [b.length, ...b] }
    /** @type {readonly number[]} */
    const body = [1, ...enc(module), ...enc(name), 0, 0]
    const bytes = Uint8Array.from([
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
        0x02, body.length, ...body,
    ])
    return new WebAssembly.Module(bytes)
}

/** Whether instantiation refuses `f`: a missing import is a `LinkError`, and a missing import module is a `TypeError`. @type {(f: () => void) => boolean} */
const refused = f => {
    try { f(); return false } catch (e) { return e instanceof WebAssembly.LinkError || e instanceof TypeError }
}

const host = (/** @type {readonly unknown[]} */ values, /** @type {import('../../wasm/layout/types.ts').Layout} */ layout) =>
    jsTestHost(values, layout.data, layout.entries)

const contract = contractFactory()

/** Rows of the L0 view that only the test host answers, one of each group of its rows. */
const viewRows = /** @type {const} */ (['make_string', 'make_bigint', 'read_words', 'kind', 'same', 'begin_array', 'push', 'seal', 'throw', 'make_function', 'frame', 'dup', 'drop', 'dup_ref', 'drop_ref', 'same_ref', 'call', 'text', 'length'])

/**
 * The runtime that a program lowers over, L1 lowered in it, as the
 * compiler's own build lowers one: made once by the proof that needs it,
 * since lowering L1 takes seconds.
 *
 * @type {() => import('../../from_fast/types.ts')._LowerRuntime}
 */
const withL1 = () => {
    const errorsText = readFileSync(new URL('../../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8')
    const errors = assertOk(errorTable(assertOk(sourceOf(errorsText)).fast))
    const l1 = assertOk(readL1())
    return { ...l1Runtime(errors), l1: assertOk(lower(l1Whole, l1Runtime(errors))(l1.fast, l1.imports)) }
}

/**
 * A linked program of the source `text` over `runtime`: lowered, checked
 * and emitted.
 *
 * @type {(runtime: import('../../from_fast/types.ts')._LowerRuntime) => (text: string) => WebAssembly.Module}
 */
const programOf = runtime => text => {
    const { fast, imports } = assertOk(sourceOf(text))
    return new WebAssembly.Module(Uint8Array.from(write(emit(assertOk(readyWasm(assertOk(lower({}, runtime)(fast, imports))))))))
}

/**
 * What loading `compiled` on a fresh contract host throws, or `undefined`
 * where it loads.
 *
 * @type {(compiled: WebAssembly.Module) => unknown}
 */
const loadThrows = compiled => {
    try {
        loadProgram(contract)(compiled)
        return undefined
    } catch (e) {
        return e
    }
}

/** A helper that throws its argument where it is `'boom'`, so that the lowering does not see a function that never answers. */
const thrower = /** @type {const} */ ("const g = x => { if (x === 'boom') { throw x } return x }\n")

export const proof = {
    // A module constant that throws makes `init` throw its value, as Node's import of the module throws it, not
    // the bare `unreachable` of the trap that ends `init`: L1's error, a string, an object, and a function of the
    // IR, which stays callable.
    initThrows: () => {
        const program = programOf(withL1())
        assertEq(loadThrows(program('const c = [1, 2][5].x\nexport default a => [a, c]\n')), 'TypeError: Cannot convert undefined or null to object')
        assertEq(loadThrows(program(`${thrower}const c = g('boom')\nexport default a => [a, c]\n`)), 'boom')
        const o = /** @type {{ readonly e: unknown, readonly l: readonly unknown[] }} */ (loadThrows(program(`const g = x => { if (x === 'boom') { throw { e: x, l: [1, 'two'] } } return x }\nconst c = g('boom')\nexport default a => [a, c]\n`)))
        assertEq(`${o.e} ${o.l.join()}`, 'boom 1,two')
        const f = /** @type {(y: unknown) => readonly unknown[]} */ (loadThrows(program(`const g = x => { if (x === 'boom') { throw y => [x, y] } return x }\nconst c = g('boom')\nexport default a => [a, c]\n`)))
        assertEq(f(2).join(), 'boom,2')
        // one that no function reads throws too, itself or in one that it reads
        assertEq(loadThrows(program('const c = null.length\nexport default a => a\n')), 'TypeError: Cannot convert undefined or null to object')
        assertEq(loadThrows(program(`${thrower}const c = [g('boom')]\nconst d = [c]\nexport default a => a\n`)), 'boom')
        // a module whose constants make no throw loads
        assertEq(loadThrows(program(`${thrower}const c = g('fine')\nexport default a => [a, c]\n`)), undefined)
    },
    // An export that is no function is a function `value.k` of no parameters that answers its value, each time the same
    // one, which `init` made: a value of each kind, and a function that the program computed, which stays callable.
    valueExports: () => {
        const { exports, host } = loadProgram(contract)(programOf(withL1())("const mk = a => b => [a, b]\nexport const n = -0\nexport const o = { a: [1, 'two', 3n] }\nexport const u = undefined\nexport const f = mk(5)\nexport const g = x => [x, o]\n"))
        assertEq(Object.keys(exports).filter(k => ['n', 'o', 'u', 'f', 'g'].includes(k)).join(), 'g')
        const valueOf = (/** @type {string} */ k) => host.take(/** @type {() => bigint} */ (exports[`value.${k}`])())
        assert(Object.is(valueOf('n'), -0))
        assertEq(valueOf('u'), undefined)
        const { a } = /** @type {{ readonly a: readonly unknown[] }} */ (valueOf('o'))
        assertEq(`${a.join()} ${typeof a[2]}`, '1,two,3 bigint')
        const f = /** @type {(b: unknown) => readonly unknown[]} */ (valueOf('f'))
        assertEq(f(7).join(), '5,7')
        // a function with a rest parameter is such a value, which takes any count of arguments
        const rest = loadProgram(contract)(programOf(withL1())('export const r = (a, ...b) => [a, b.length, b]\n'))
        const r = /** @type {(...a: readonly unknown[]) => readonly unknown[]} */ (rest.host.take(/** @type {() => bigint} */ (rest.exports['value.r'])()))
        assertEq([r(), r(1), r(1, 2, 3)].map(x => x.join()).join(' '), ',0, 1,0, 1,2,2,3')
        // a constant that throws throws as the module loads, as Node's import does
        assertEq(loadThrows(programOf(withL1())('export const v = [1, 2][5].x\n')), 'TypeError: Cannot convert undefined or null to object')
    },
    // A program loader offers no `frame`, and the loader offers no `fjs:l1-native`.
    refuses: () => {
        assert(refused(() => loadProgram(host)(importing('fjs:host', 'frame'))))
        assert(refused(() => load(host)(importing('fjs:l1-native', 'numberToString'))))
        assert(refused(() => loadProgram(host)(importing('fjs:l1-native', 'numberToString'))))
    },
    // `fn_same` is the contract's identity import, so a module that imports only it instantiates.
    same: () => {
        const { exports } = loadProgram(host)(importing('fjs:host', 'fn_same'))
        assert(exports !== undefined)
    },
    // The debug check is a row the program loader offers, so a module that imports only it instantiates.
    kind: () => {
        const { exports } = loadProgram(host)(importing('fjs:host', 'kind_ref'))
        assert(exports !== undefined)
    },
    // The contract host answers exactly the contract rows and `kind_ref`, under their `fjs:host` names.
    contractRows: () => {
        assert(Object.keys(jsHost().imports).join() === contractRows.join())
        for (const k of contractRows.filter(k => k.startsWith('fn_') || k === 'kind_ref')) {
            assert(loadProgram(contract)(importing('fjs:host', k)).exports !== undefined)
        }
    },
    // A module that imports an L0 view row fails to instantiate on the contract host, through either loader, and
    // loads on the test host: the line between the two hosts is at instantiation, not at a call.
    contractRefusesView: () => {
        for (const k of viewRows) {
            assert(refused(() => load(contract)(importing('fjs:l0', k))))
            assert(refused(() => loadProgram(contract)(importing('fjs:host', k))))
            assert(load(host)(importing('fjs:l0', k)).exports !== undefined)
        }
    },
}
