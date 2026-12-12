/**
 * The browser handler for `instantiateIr`: fetches an IR-emitted program,
 * compiles it, and binds an `invoke` for the page.
 *
 * @module
 *
 * @import { ToAsyncOperationMap } from '../../../effects/types.ts'
 * @import { InstantiateIr } from '../../../effects/browser/types.ts'
 */

import { io } from '../../../effects/module.mjs'
import { fetchOk } from '../../../effects/browser/module.mjs'
import { compileIr } from './host.mjs'

/** @type {ToAsyncOperationMap<InstantiateIr>} */
export const instantiateIrOperationMap = {
    instantiateIr: (programPath, exportName) => io(async () => {
        const before = performance.now()
        const programBytes = await (await fetchOk(programPath)).arrayBuffer()
        const fetchMs = performance.now() - before
        const compiled = compileIr(programBytes, exportName)
        return { invoke: compiled.invoke, startup: fetchMs + compiled.startup }
    }),
}
