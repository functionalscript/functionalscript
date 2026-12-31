/**
 * The text of a module, and of [L1](../../../../wasm/runtime/l1/module.f.js),
 * as the lowering reads it: normalized FAST with its imports, as the
 * compiler makes it. Nothing here reads L1's generated case tables, so that
 * a generator can run it before they are made.
 *
 * @module
 *
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { AstImport } from '../../../../compiler/ast/types.ts'
 * @import { Block } from '../../../../js/ast/types.ts'
 */

import { error, mapOk } from '../../../../types/result/module.f.js'
import { tryUnresolved } from '../../../../compiler/edag/module.f.js'
import { parse } from '../../../../compiler/transpiler/module.f.js'
import { toFast } from '../../../../edag/to_fast/module.f.js'
import { iface as arrays } from '../../../runtime/containers/module.f.js'
import { bundle } from '../../bundle/module.f.js'

/**
 * The normalized FAST of a module's text and its imports: parsed, lowered
 * to the EDAG and converted back, which is what
 * [`definition.fast.mjs`](../../../../../doc/sasha-gil/ir/definition.fast.mjs)
 * prints. FAST reads import `i` from the arguments of the module, and
 * `imports[i]` says what it is.
 *
 * @type {(text: string) => Result<{ readonly fast: Block, readonly imports: readonly AstImport[] }, string>}
 */
export const sourceOf = text => {
    const ast = parse('')(text)
    if (ast[0] === 'error') { return error(`parse: ${ast[1].message}`) }
    const unresolved = tryUnresolved(ast[1])
    if (unresolved[0] === 'error') { return unresolved }
    const { edag, imports } = unresolved[1]
    return mapOk(/** @type {(fast: Block) => { readonly fast: Block, readonly imports: readonly AstImport[] }} */ (fast => ({ fast, imports })))(toFast(edag))
}

/** The runtime that L1 is lowered over: the specifiers by which it imports the L0 view and its native rows, and the interface of the runtime's containers. */
export const runtime = /** @type {const} */ ({ l0: '../l0/module.f.js', native: './native/module.f.js', arrays })

/** The specifier by which L1 imports its error table. */
export const errorsSpecifier = /** @type {const} */ ('./error/module.f.js')

/** The specifier by which L1 imports its case tables. */
export const tablesSpecifier = /** @type {const} */ ('./case/gen.module.f.js')

/**
 * The normalized FAST of [L1](../../../../wasm/runtime/l1/module.f.js) and its
 * imports, as {@link sourceOf} answers for one file: its submodules linked
 * into one module by [`bundle`](../../bundle/module.f.js), over the L0 view,
 * the native rows, the error table and the case tables, which stay its
 * imports. `read` answers the text of a file by its path relative to L1's
 * directory, `null` where there is none.
 *
 * @type {(read: (path: string) => string | null) => Result<{ readonly fast: Block, readonly imports: readonly AstImport[] }, string>}
 */
export const l1Source = read => bundle(read, 'module.f.js', [runtime.l0, runtime.native, errorsSpecifier, tablesSpecifier])
