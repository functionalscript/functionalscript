import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { irExportName, irFileName, irPrograms } from './module.f.js'

export const proof = {
    names: () => {
        assertEq(irFileName('collatz'), 'collatz.ir.wasm')
        assertEq(irExportName, 'run')
        assertStructurallySame(irPrograms, ['collatz', 'sort'])
    },
}
