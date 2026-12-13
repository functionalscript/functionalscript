/**
 * Execute the emitted Collatz demo through WebAssembly using the JavaScript
 * counting host. This exercises the program without a compiled NaNVM L0.
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { counting } from '../../../ir/l0/host/count/module.mjs'
import { host } from '../../../ir/native/host/module.mjs'
import { layoutOf } from '../../../ir/wasm/layout.mjs'
import { programBytes } from '../ir/lower.mjs'
import { irExportName } from '../ir/module.f.js'
import { run } from './ir.f.js'

export const proof = {
    wasm: () => {
        const program = new WebAssembly.Module(programBytes('collatz'))
        const { data, scratch, entries } = layoutOf(program)
        const h = counting([], data, entries, undefined, scratch)
        const { exports } = new WebAssembly.Instance(program, {
            'fjs:l0': h.imports,
            'fjs:l1-native': {
                ...host(h.read, h.own, h.fail),
                numberRemainder: () => { throw new Error('Collatz called the host remainder') },
            },
        })
        // the host reads the IR's result through the program's readers (no-Rust 7c1)
        h.bind?.(exports)
        if (typeof exports.init === 'function') { exports.init() }
        h.keep()
        const invoke = exports[irExportName]
        assert(typeof invoke === 'function', irExportName)
        const result = invoke()
        const report = h.read(result)
        h.imports.drop(result)
        assertEq(report, run())
    },
}
