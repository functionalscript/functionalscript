/**
 * The types of the [bundle](./module.f.js).
 *
 * @module
 */

import type { AstImport } from '../../../compiler/ast/types.ts'
import type { _Resolved } from '../../../compiler/edag/types.ts'

/** A tree's state: its linked modules by path, and the result's imports so far. */
export type _State = {
    readonly linked: readonly (readonly [string, _Resolved])[]
    readonly imports: readonly AstImport[]
}
