/** Rendering context; placement and transfer selection are already complete. @module */

import type { Primitive } from '../../media/datajs/types.ts'
import type { BindingId, LoopTarget, Step } from '../../js/ast/types.ts'
import type { Block, Function, Statement, Value } from '../../js/ast/prepare/types.ts'
import type { Literals, Options, Printed, StaticLink } from './types.ts'
import type { List } from '../../types/list/types.ts'
import type { PersistentMap } from '../../types/map/types.ts'
import type { RequiredMap } from '../../types/object/types.ts'

export type _StaticValue = Primitive | _Descriptor
export type _ContainerLiteral = Extract<Value, readonly ['array' | 'object', unknown]>
export type _ContainerVisit = { readonly kind: 'container'; readonly value: _ContainerLiteral; readonly id: BindingId | null }
export type _ContainerItem = _StaticValue | { readonly id: null; readonly definition: _Definition }
export type _Container =
    | { readonly kind: 'Array'; readonly items: readonly _ContainerItem[] }
    | { readonly kind: 'Object'; readonly fields: readonly (readonly [string, _ContainerItem])[] }
export type _Definition = _Container | { readonly kind: 'Function'; readonly fn: Function }
export type _Descriptor = { readonly id: BindingId; readonly definition: _Definition }
export type _StaticBindings = PersistentMap<BindingId, _StaticValue>

export type _Tokens = RequiredMap<'keyword' | 'literal' | 'string' | 'number', (text: string) => string>

export type _Context = Omit<Options, 'runtime'> & {
    readonly tupleRoot?: Block | undefined
    readonly linkSlots?: readonly (readonly [string, number])[] | undefined
    /** The target index of every function this point is inside, outermost first. */
    readonly carriers?: readonly number[] | undefined
    /** The module binding or the index of the runtime in a closure's capture frame. */
    readonly runtime: string | number | null
    readonly tokens: _Tokens
    readonly captures?: _StaticBindings | undefined
    readonly moduleInit?: boolean
    readonly native?: boolean
    /**
     * What a supplied binding reads as, for a slot of the frame or of the arguments the same slot lent, and
     * for a slot or a constant the value seen where it lives.
     */
    readonly bindings: readonly (readonly [BindingId, Printed<string>, (Printed<string> | undefined)?, Printed<string>?])[]
    readonly ownership?: undefined | {
        readonly aliases: PersistentMap<BindingId, BindingId>
        readonly moves: PersistentMap<BindingId, Statement | null>
    }
    readonly moveLocal?: BindingId | undefined
    readonly owner?: Statement
    readonly names?: _Names
    /** The literals the enclosing scope declares as statics; absent where nothing declares them. */
    readonly literals?: Literals | undefined
    readonly ready?: readonly PersistentMap<unknown, _Output>[]
}

export type _Names = {
    readonly containers: PersistentMap<Value, _Container>
    readonly staticBindings: _StaticBindings
    readonly staticFunctions: PersistentMap<Function, _StaticBindings>
    /** The linked built-ins a function carries in its frame, by the function's target index. */
    readonly links: PersistentMap<number, readonly StaticLink[]>
    /** How many values read each binding; a spelling that borrows in place is counted with the rest. */
    readonly reads: PersistentMap<BindingId, number>
    /**
     * The locals nothing writes: a `define` inside a function with its value, which it binds seen where it
     * lives if that value is, and `null` for every other one, which keeps a value of its own.
     */
    readonly locals: PersistentMap<BindingId, readonly [Value] | null>
    readonly literals: Literals
    readonly bindings: PersistentMap<BindingId, string>
    readonly loops: PersistentMap<LoopTarget, string>
}

/** Statement blocks need explicit transfers. Function bodies can return a trailing expression. */
export type _BlockMode = 'statement' | 'value' | 'function'

/** A suspended spelling operation; each child is completed before its parent. */
export type _Task =
    | { readonly kind: 'value'; readonly context: _Context; readonly value: Value }
    | { readonly kind: 'block'; readonly callable?: Function; readonly context: _Context; readonly block: Block; readonly mode: _BlockMode }
    | { readonly kind: 'statement'; readonly context: _Context; readonly statement: Statement; readonly members?: readonly Function[] }
    | { readonly kind: 'steps'; readonly context: _Context; readonly step: Step<Value> | undefined; readonly property: boolean; readonly member: boolean }

export type _Output = Printed<string | readonly string[]>
export type _Frame = {
    readonly task: _Task
    readonly children: readonly _Task[]
    readonly index: number
    readonly values: List<_Output>
}
