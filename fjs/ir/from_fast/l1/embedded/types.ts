/**
 * The type of [L1 as data](./module.f.js).
 *
 * @module
 */

import type { AstImport } from '../../../../compiler/ast/types.ts'
import type { Block } from '../../../../js/ast/types.ts'
import type { _Errors } from '../../types.ts'

/** L1's normalized FAST, its imports, and its error table. */
export type L1 = {
    readonly fast: Block
    readonly imports: readonly AstImport[]
    readonly errors: _Errors
}
