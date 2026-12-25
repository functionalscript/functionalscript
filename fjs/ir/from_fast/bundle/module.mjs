/**
 * [L1](../../../wasm/runtime/l1/module.f.js) read from its files, as the
 * lowering takes it: the effect of reading each file that
 * [`l1Source`](../l1/source/module.f.js) links into one module.
 *
 * @module
 */

import { existsSync, readFileSync } from 'node:fs'

import { l1Source } from '../l1/source/module.f.js'

/** L1's directory. */
const l1 = new URL('../../../wasm/runtime/l1/', import.meta.url)

/** The text of a file of L1 by its path relative to L1's directory, `null` where there is none. @type {(path: string) => string | null} */
const read = path => {
    const url = new URL(path, l1)
    return existsSync(url) ? readFileSync(url, 'utf8') : null
}

/** The normalized FAST of L1 and its imports, or why it could not be read. */
export const readL1 = () => l1Source(read)
