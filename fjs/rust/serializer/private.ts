/** Rendering context; placement and transfer selection are already complete. @module */

import type { BindingId, Step } from '../../js/ast/types.ts'
import type { Block, Function, Statement, Value } from '../../js/ast/prepare/types.ts'
import type { _Context, _Output } from './types.ts'
import type { List } from '../../types/list/types.ts'
import type { PersistentMap } from '../../types/map/types.ts'

export type _Branch = Extract<Statement, readonly ['if', ...unknown[]]>
export type _Counts = PersistentMap<BindingId, number>
export type _Terminals = PersistentMap<_Branch, readonly [before: _Counts, after: _Counts]>
export type _TerminalPath = readonly [Block] | readonly [_Branch, _Counts]

export type _SnapshotPath = readonly [statements: readonly Statement[], start: number, active: PersistentMap<BindingId, boolean>]

/** A `define` of a module initializer with the lines it spells. */
export type _Define = readonly [statement: readonly ['define', BindingId, Value], text: readonly string[]]

/** Statement blocks need explicit transfers. Function bodies can return a trailing expression. */
export type _BlockMode = 'statement' | 'value' | 'function'

/** A suspended spelling operation; each child is completed before its parent. */
export type _Task =
    | { readonly kind: 'value'; readonly context: _Context; readonly value: Value }
    | { readonly kind: 'block'; readonly callable?: Function; readonly context: _Context; readonly block: Block; readonly mode: _BlockMode }
    | { readonly kind: 'statement'; readonly context: _Context; readonly statement: Statement; readonly members?: readonly Function[] }
    | { readonly kind: 'steps'; readonly context: _Context; readonly step: Step<Value> | undefined; readonly property: boolean; readonly member: boolean }

export type _Frame = {
    readonly task: _Task
    readonly children: readonly _Task[]
    readonly index: number
    readonly values: List<_Output>
}
