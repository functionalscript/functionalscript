/**
 * The types of the [compiler's build](./compiler-wasm.mjs) by hand
 * ([compiler-wasm.md](./compiler-wasm.md)).
 *
 * @module
 */

import type { Checked } from '../../../fjs/ir/types.ts'

/** What a target makes of a checked module: the output, its size in bytes and the size of each function, by its name. */
export type Emitted<T> = (checked: Checked) => readonly [T, number, readonly (readonly [string, number])[]]
