/**
 * Execute the emitted Collatz demo through WebAssembly on the contract
 * host (`jsHost`), which answers no L0 view row. This exercises the
 * program without a compiled NaNVM L0.
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { jsHost } from '../../../ir/host/js/module.mjs'
import { host } from '../../../ir/native/host/module.mjs'
import { layoutOf } from '../../../ir/wasm/layout.mjs'
import { programBytes } from '../ir/lower.mjs'
import { irExportName } from '../ir/module.f.js'
import { run } from './ir.f.js'

export const proof = {
    wasm: () => {
        const program = new WebAssembly.Module(programBytes('collatz'))
        assertEq(WebAssembly.Module.imports(program).map(i => `${i.module}.${i.name}`).join(' '),
            'fjs:host.fn_dup fjs:host.fn_drop fjs:host.fn_length fjs:host.fn_call fjs:host.fn_text fjs:host.memory fjs:host.table fjs:host.data_base fjs:host.table_base')
        const { data, scratch, entries } = layoutOf(program)
        const h = jsHost([], data, entries, undefined, scratch)
        const { exports } = new WebAssembly.Instance(program, {
            'fjs:host': h.imports,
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
        const report = h.take(result)
        h.drop(result)
        assertEq(report, run())
    },
}
