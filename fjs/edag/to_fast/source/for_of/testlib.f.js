/**
 * The constructors of FAST that the proofs of this folder share.
 *
 * @import { BindingId, Block, Item, Statement, Value } from '../../../../js/ast/types.ts'
 */

/** A block that only answers a value. @type {(value: Value) => Block} */
export const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** A definition that its block requires. @type {(id: BindingId, value: Value) => Statement} */
export const define = (id, value) => ['define', id, value, 'required']

/** @type {(values: readonly Item<Value>[]) => Value} */
export const array = values => ['array', values]
