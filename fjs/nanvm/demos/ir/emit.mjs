/**
 * Emits the IR / direct-to-WASM modules the sort and Collatz pages load:
 * lowers each `ir.f.js` and writes `<name>.ir.wasm` under
 * `nanvm/demos/wasm/`. The page runs them on a JavaScript host, with no
 * NaNVM L0 beside them (no-Rust 7e). Invoked from `nanvm/demos/gen.build.sh`.
 *
 * Usage (repository root):
 *   node ./fjs/nanvm/demos/ir/emit.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { here, programBytes } from './lower.mjs'
import { irFileName, irPrograms } from './module.f.js'

const outDir = here('nanvm/demos/wasm/')
mkdirSync(outDir, { recursive: true })

for (const name of irPrograms) {
    const bytes = programBytes(name)
    const dest = new URL(irFileName(name), outDir)
    writeFileSync(dest, bytes)
    console.log(`wrote ${dest.pathname} (${bytes.length} bytes)`)
}
