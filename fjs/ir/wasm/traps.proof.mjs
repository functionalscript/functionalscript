/**
 * The code that a trap stores before its `unreachable`, as the engine
 * runs it: `trap_reason` holds the code of the site that trapped, and the
 * module's `fjs.traps` section gives the site's text
 * ([trap-text.md](../todo/trap-text.md)), in a debug build, which the
 * emitter's `reasons` asks for. A release build stores nothing.
 *
 * @import { Module } from '../types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { check } from '../check/module.f.js'
import { f64, fn } from '../module.f.js'
import { guarded, trapSites as sites } from '../testlib.f.js'
import { fromSections, name, textOf } from './traps/module.f.js'
import { emit } from './module.f.js'
import { compiledOf, thrown } from './proof.mjs'

/** A debug build of `m`: each trap stores its site's code. @type {(m: Module) => WebAssembly.Module} */
const debugOf = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(m)), true, true))))

/**
 * The module of `m`, made, and what the text of its trap is after `f`
 * calls its exports: `null` where nothing trapped.
 *
 * @type {(m: Module) => { readonly exports: WebAssembly.Exports, readonly text: (f: () => unknown) => string | null, readonly table: readonly (readonly [string, string])[] }}
 */
const made = m => {
    const compiled = debugOf(m)
    const table = assertOk(fromSections(WebAssembly.Module.customSections(compiled, name).map(s => [...new Uint8Array(s)])))
    const { exports } = new WebAssembly.Instance(compiled, {})
    const reason = /** @type {WebAssembly.Global} */ (exports.trap_reason)
    return {
        exports, table,
        text: f => {
            const e = thrown(f)
            if (e === null) { return null }
            assert(e instanceof WebAssembly.RuntimeError)
            return textOf(table, reason.value)
        },
    }
}

export const proof = {
    // One entry per function and reason, in the order of the functions.
    table: () => {
        assertStructurallySame(made(sites).table, [['pick', 'not a value'], ['pick', 'two'], ['never', 'not a value']])
    },
    // Each trap stores its own site's code; a call that returns stores none.
    codes: () => {
        const { exports, text } = made(sites)
        const pick = /** @type {(x: number) => number} */ (exports.pick)
        const never = /** @type {(x: number) => number} */ (exports.never)
        assertEq(/** @type {WebAssembly.Global} */ (exports.trap_reason).value, 0)
        assertEq(text(() => pick(5)), null)
        assertEq(text(() => pick(0)), 'pick: not a value')
        assertEq(text(() => pick(2)), 'pick: two')
        assertEq(text(() => pick(1)), 'pick: not a value')
        assertEq(text(() => never(0)), 'never: not a value')
    },
    // A guarded constant read before `init` is a site of the function that reads it.
    beforeInit: () => {
        const { exports, text } = made(guarded)
        assertEq(text(() => /** @type {() => number} */ (exports.readK)()), 'readK: k read before init')
    },
    // A module with no trap site has neither the global nor the section.
    noSite: () => {
        const compiled = debugOf({ imports: [], functions: [['id', fn([['x', f64]], f64, x => x)]], exports: ['id'] })
        assertEq(WebAssembly.Module.exports(compiled).map(e => e.name).join(), 'id')
        assertEq(WebAssembly.Module.customSections(compiled, name).length, 0)
    },
    // A release build traps as it did: no global, no section.
    release: () => {
        const compiled = compiledOf(sites)
        assertEq(WebAssembly.Module.exports(compiled).map(e => e.name).join(), 'pick,never')
        assertEq(WebAssembly.Module.customSections(compiled, name).length, 0)
    },
}
