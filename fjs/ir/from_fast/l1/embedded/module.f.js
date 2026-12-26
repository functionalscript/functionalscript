/**
 * [L1](../../../../wasm/runtime/l1/module.f.js) as data inside a program:
 * its normalized FAST with its imports, and its error table, which
 * [the generator](../../../build/gen/module.f.js) read from its files, so
 * that a compiler lowers over it with no file of the repository beside it.
 * It is [packed](./pack/module.f.js), and unpacked as this module starts.
 *
 * @module
 *
 * @import { AstImport } from '../../../../compiler/ast/types.ts'
 * @import { Block } from '../../../../js/ast/types.ts'
 * @import { _Errors } from '../../types.ts'
 * @import { Packed } from './pack/types.ts'
 * @import { L1 } from './types.ts'
 */

import { parts, rest } from './gen.data/module.js'
import { unpack } from './pack/module.f.js'

const { exit, imports, errors } = /** @type {{ readonly exit: Block['exit'], readonly imports: readonly AstImport[], readonly errors: _Errors }} */ (unpack(/** @type {Packed} */ (rest)))

/** L1, as the lowering takes it. @type {L1} */
export const l1 = {
    fast: { statements: /** @type {readonly Packed[]} */ (parts).flatMap(part => /** @type {Block['statements']} */ (unpack(part))), exit },
    imports,
    errors,
}
