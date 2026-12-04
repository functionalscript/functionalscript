/**
 * Types private to the runtime's printer, `module.f.js`.
 *
 * @module
 */

import type { Exp } from '../../../edag/types.ts'
import type { RuntimeUses } from '../../../edag/rust/types.ts'
import type { SuppliedValue } from '../types.ts'

/** Required module initialization followed by its namespace/value. */
export type _Sequenced = {
    readonly prefix: readonly Exp[]
    readonly value: Exp
}

/**
 * A module-level node the `statics` table holds, resolved: a function, a
 * built-in; a native static the table lists as itself, no built-in of the
 * module's; or anything else, no built-in.
 */
export type _Resolved = readonly ['function', readonly unknown[]] | readonly ['native', Exp] | readonly ['other', Exp]

/**
 * A built-in the `statics` export names: its id, `Object.is`, and the
 * function node the id resolves to, which carries the NativeFunction text
 * of the id's last key.
 */
export type _BuiltIn = {
    readonly name: string
    readonly node: readonly unknown[]
}

/**
 * The runtime module: its built-ins, the value the ordinary backend prints,
 * and the exports a pruning selects from, the `runtime` object, the
 * `statics` table and the `member` table, if the module has one.
 */
export type _Table = {
    readonly builtIns: readonly _BuiltIn[]
    readonly value: Exp
    readonly supplied: readonly SuppliedValue[]
    readonly runtime: Exp
    readonly statics: Exp
    readonly member: Exp | undefined
}

/** What to print of the runtime: all of it, or what a program uses. */
export type _Selection = RuntimeUses | undefined
