/**
 * The types of the [compiler's build](./compiler-wasm.mjs) by hand
 * ([compiler-wasm.md](./compiler-wasm.md)).
 *
 * @module
 */

import type { Ready } from '../../../fjs/ir/pipeline/types.ts'

/** What a target makes of what the pass pipeline answers: the output, its size in bytes and the size of each function, by its name. */
export type Emitted<T> = (ready: Ready) => readonly [T, number, readonly (readonly [string, number])[]]
