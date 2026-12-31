/**
 * Code values are table-relative. Compatible IR signatures alone do not
 * guarantee a correct target binding across independently emitted modules.
 *
 * @import { Module } from '../types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { sameShape } from '../check/binding/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { call, call_ref, code, codeOf, f64, fn, lit, signature } from '../module.f.js'
import { layoutOf } from './layout.mjs'
import { compiledOf } from './proof.mjs'

const callback = code([], f64)

/** @type {Module} */
const provider = {
    // A hosted ABI makes the table and its base loader-provided.
    imports: [['Anchor', {
        abi: 'test:anchor', types: [],
        functions: [['ping', signature([], f64)]],
    }]],
    functions: [
        ['good', fn([], f64, lit(f64, 41))],
        ['get', fn([], callback, codeOf('good'))],
    ],
    exports: ['get'],
}

/** @type {Module} */
const consumer = {
    imports: [['Provider', {
        abi: 'test:provider', types: [],
        functions: [['get', signature([], callback)]],
    }]],
    functions: [
        ['decoy', fn([], f64, lit(f64, 99))],
        ['getDecoy', fn([], callback, codeOf('decoy'))],
        ['run', fn([], f64, call_ref(call('Provider', 'get', []), []))],
    ],
    exports: ['getDecoy', 'run'],
}

const binaries = () => {
    const p = assertOk(lifetime(provider))
    const c = assertOk(lifetime(consumer))
    const actual = assertNotNullish(assertOk(check(p)).functions.find(([k]) => k === 'get'))[1]
    const iface = assertNotNullish(assertOk(check(c)).imports.find(([k]) => k === 'Provider'))[1]
    const required = assertNotNullish(iface.functions.find(([k]) => k === 'get'))[1]
    assert(sameShape(required, actual))
    return /** @type {const} */ ([compiledOf(p), compiledOf(c)])
}

/**
 * The host chooses actual table objects and placement. In the unsafe
 * cases it binds them despite the violated realization obligation.
 * @param {boolean} shared
 * @param {number} providerBase
 * @param {number} consumerBase
 */
const run = (shared, providerBase, consumerBase) => {
    const [p, c] = binaries()
    assertEq(layoutOf(p).entries, 1)
    assertEq(layoutOf(c).entries, 1)
    assertStructurallySame(WebAssembly.Module.imports(p), [
        { module: 'test:anchor', name: 'table', kind: 'table' },
        { module: 'test:anchor', name: 'table_base', kind: 'global' },
    ])
    assertStructurallySame(WebAssembly.Module.imports(c), [
        { module: 'test:provider', name: 'get', kind: 'function' },
        { module: 'test:provider', name: 'table', kind: 'table' },
        { module: 'test:provider', name: 'table_base', kind: 'global' },
    ])
    const capacity = Math.max(providerBase + layoutOf(p).entries, consumerBase + layoutOf(c).entries)
    const table = new WebAssembly.Table({ initial: capacity, element: 'anyfunc' })
    const target = shared ? table : new WebAssembly.Table({ initial: capacity, element: 'anyfunc' })
    const { get } = new WebAssembly.Instance(p, {
        'test:anchor': { table, table_base: providerBase },
    }).exports
    assert(typeof get === 'function')
    assertEq(get(), providerBase)
    const { getDecoy, run } = new WebAssembly.Instance(c, {
        'test:provider': { get, table: target, table_base: consumerBase },
    }).exports
    assert(typeof getDecoy === 'function' && typeof run === 'function')
    assertEq(get(), providerBase)
    assertEq(getDecoy(), consumerBase)
    return run()
}

export const proof = /** @type {const} */ ({
    separateTables: () => {
        assertEq(run(false, 0, 0), 99)
    },
    disjointPlacement: () => {
        assertEq(run(true, 0, 1), 41)
        // Nonzero relocation of both components also works.
        assertEq(run(true, 5, 2), 41)
    },
    overlappingPlacement: () => {
        assertEq(run(true, 0, 0), 99)
        assertEq(run(true, 3, 3), 99)
    },
})
