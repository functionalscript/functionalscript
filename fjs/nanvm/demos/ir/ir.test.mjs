/**
 * Host proof that the sort and Collatz IR programs lower, emit, and run on
 * the JavaScript host with the same report text as JavaScript — the effect
 * is WebAssembly instantiation. The programs need no NaNVM L0 (no-Rust 7e).
 *
 * ```sh
 * node --test ./fjs/nanvm/demos/ir/ir.test.mjs
 * ```
 */

import { test } from 'node:test'
import { assert, assertEq } from '../../../asserts/module.f.js'
import { layoutOf } from '../../../ir/wasm/layout.mjs'
import { run as collatzJs } from '../collatz/ir.f.js'
import { run as sortJs } from '../sort/ir.f.js'
import { bindIr } from './host.mjs'
import { programBytes } from './lower.mjs'
import { irExportName } from './module.f.js'

/** @type {(name: string, js: () => string) => void} */
const checkProgram = (name, js) => {
    const mod = new WebAssembly.Module(programBytes(name))
    // the program imports nothing of NaNVM's own: no `fjs:l1-native` row
    assert(WebAssembly.Module.imports(mod).every(i => i.module === 'fjs:l0'))
    const { data, entries } = layoutOf(mod)
    assert(data >= 0)
    assert(entries >= 0)
    const { invoke } = bindIr(mod, irExportName)
    assertEq(invoke().value, js())
    // a second call makes a fresh host and answers the same
    assertEq(invoke().value, js())
}

test('collatz', () => {
    checkProgram('collatz', collatzJs)
})

test('sort', () => {
    checkProgram('sort', sortJs)
})
