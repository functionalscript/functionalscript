/**
 * Types of D1: the names of a module, the body of a function,
 * the frames of the solver, and what it answers.
 *
 * @module
 */

import type { BindingId, Block, Entry, Function as FastFunction, Statement, Value } from '../../../../js/ast/types.ts'
import type { ById } from '../../../../js/ast/by_id/types.ts'
import type { IndexMap } from '../../../../types/index_map/types.ts'
import type { OrderedMap } from '../../../../types/ordered_map/types.ts'

/** What a field of a literal shows of its value where the literal stands. */
export type Kind = 'number' | 'string' | 'boolean' | 'bigint' | 'null' | 'undefined' | 'site' | 'unknown'

/** A list built by adding ahead of it, whose items a loop takes one by one. */
export type Chain<T> = { readonly first: T, readonly tail: Chain<T> } | null

/**
 * What the walk of a module finds: a read of a binding as a value; a
 * function that is a value where it stands, and one that is not; a binding
 * that reads another; a binding that a function defines; a capture.
 */
export type Found =
    | readonly ['read', BindingId]
    | readonly ['value' | 'function', FastFunction]
    | readonly ['alias', BindingId, BindingId]
    | readonly ['named', BindingId, FastFunction]
    | readonly ['capture', BindingId, Value]

/** What a binding is where a function or a capture defines it: the function, or the capture's number and value. */
export type Known = readonly ['named', FastFunction] | readonly ['capture', number, Value]

export type Names = {
    /** The binding that a binding names, through its aliases. */
    readonly root: (b: BindingId) => BindingId
    /** Whether the lowering calls the function that a binding names as a value, each argument one of `any`. */
    readonly valued: (b: BindingId) => boolean
    readonly named: ById<FastFunction>
    readonly known: ById<Known>
    /** The keys of the functions that the lowering does not inline because they are values. */
    readonly escaping: OrderedMap<boolean>
    /** The bindings that the module's own statements define. */
    readonly defined: ById<boolean>
    /** Every function, by its key. */
    readonly functions: OrderedMap<FastFunction>
    /** How many captures the module has. */
    readonly captures: number
}

/** A node of a body: its number, or what a value with no node is, `plain` or `none`. */
export type Local = number

/** A literal of a body: its node, its named fields in order, what each shows, each field's node, whether it has only named fields, and its entries. */
export type SiteFact = readonly ['site', Local, readonly string[], readonly Kind[], readonly Local[], boolean, readonly Entry<Value>[]]

/** A call of a function that the lowering inlines: its number among the body's calls, the function's key, the arguments' nodes, one for each parameter, and its own node. */
export type CallFact = readonly ['call', number, string, readonly Local[], Local]

/**
 * A fact of a body, as its reader notes it:
 * - `copy`: what a node holds goes to another;
 * - `target`: the node of a loop's parameter or result, by its name; `jump`: a node that goes to one;
 * - `return`: a node that the function returns;
 * - `load`: a read of a field (`null`: a computed key) of what a node holds, into a node;
 * - `sink`: a node whose values must be of `any`, and why;
 * - `give`: a node given to a capture, by its number; `take`: a capture read into a node;
 * - `outer`: a node of the module's body read into a node;
 * - `demand`: a function, by its key, whose body is of the program.
 */
export type Fact =
    | SiteFact
    | CallFact
    | readonly ['copy', Local, Local]
    | readonly ['target', string, Local]
    | readonly ['jump', string, Local]
    | readonly ['return', Local]
    | readonly ['load', Local, string | null, Local]
    | readonly ['sink', Local, string]
    | readonly ['give', Local, number]
    | readonly ['take', number, Local]
    | readonly ['outer', Local, Local]
    | readonly ['demand', string]

/** A reader's state: the next node's number, the node of each binding that the body binds or has read, the facts, the last first, and the number of calls. */
export type Reading = {
    readonly n: number
    readonly env: ById<Local>
    readonly facts: Chain<Fact>
    readonly calls: number
}

/** The node of a value, and the state after it. */
export type Read = readonly [Local, Reading]

/** A literal while its entries are read. */
export type Literal = {
    readonly st: Reading
    readonly fields: Chain<string>
    readonly kinds: Chain<Kind>
    /** Each named field's node. */
    readonly slots: OrderedMap<Local>
    readonly exact: boolean
}

/** What the facts tell of a node of a body. */
export type BodyNode = {
    /** Where what it holds goes in the body. */
    readonly to: Chain<number>
    /** The fields read of it, each into a node. */
    readonly loads: Chain<readonly [string | null, number]>
    /** The calls that it is an argument of: the call's number, and the parameter's. */
    readonly args: Chain<readonly [number, number]>
    /** The captures that it is given to. */
    readonly gives: Chain<number>
    /** Why it must be of `any`, or `null`. */
    readonly sunk: string | null
}

/** The body of a function, or of a module: a graph that every instance of it shares. */
export type Body = {
    /** How many nodes it has. */
    readonly count: number
    readonly nodes: IndexMap<BodyNode>
    /** The node of what it returns. */
    readonly result: Local
    readonly sites: readonly SiteFact[]
    readonly calls: readonly CallFact[]
    /** The captures that it reads, each into a node. */
    readonly takes: readonly (readonly [number, number])[]
    /** The nodes of the module's body that it reads, each into a node. */
    readonly outers: readonly (readonly [number, number])[]
    /** The keys of the functions whose bodies it asks for. */
    readonly demands: readonly string[]
    /** The nodes that hold something unknown. */
    readonly tops: readonly number[]
    /** The captures that are given something unknown. */
    readonly givenTops: readonly number[]
    readonly env: ById<Local>
}

/** An instance of a body in a context: its number, the number of its first node, the body, the context, and the function's key. */
export type Frame = {
    readonly no: number
    readonly base: number
    readonly body: Body
    readonly ctx: string
    readonly key: string
}

/** The nodes of other frames that a node's values go to. */
export type Edges = { readonly frame: Frame, readonly local: number, readonly tail: Edges } | null

/** A node of a frame: the values that it holds, sorted, and those of them that no step has given on yet. */
export type FrameNode = {
    readonly frame: Frame
    readonly local: number
    readonly to: Edges
    readonly holds: readonly number[]
    readonly fresh: readonly number[]
}

/** The solver's state: the nodes, by their numbers, the next round's, each once, and all of them. */
export type State = {
    readonly nodes: IndexMap<FrameNode>
    readonly next: Chain<number>
    readonly all: Chain<number>
}

/** The frames: how many, the next one's first node, each by its function and context, each body by its function, and those whose bodies are not walked yet. */
export type World = {
    readonly count: number
    readonly base: number
    readonly instances: OrderedMap<Frame>
    readonly bodies: OrderedMap<Body>
    readonly pending: Chain<Frame>
}

/** A literal of a frame: its fields' names, what each shows, each field's node, whether it has only named fields, and its entries. */
export type Site = readonly [Frame, readonly string[], readonly Kind[], readonly Local[], boolean, readonly Entry<Value>[]]

export type Solved = {
    /** The literals, each of a frame: a value's number is its place here. */
    readonly sites: readonly Site[]
    readonly nodes: IndexMap<FrameNode>
    readonly all: Chain<number>
    readonly steps: number
    /** Whether the solver ran past its budget. */
    readonly exhausted: boolean
}

/** What D1 counted of a module: sites (one per literal and context), literals, those made objects and those kept products, those that are objects where an unknown field's kind may join, whether the solver ran past its budget, and its steps. */
export type Stats = {
    readonly sites: number
    readonly literals: number
    readonly objects: number
    readonly products: number
    readonly relaxedObjects: number
    readonly exhausted: boolean
    readonly steps: number
}

/** The representation of an object literal, by its entries array of FAST. */
export type Of = (entries: readonly Entry<Value>[]) => 'object' | 'product'

/** D1's representation of each object literal of a module, and what it counted. */
export type Represented = {
    readonly of: Of
    /** The same where a field of a kind that a literal does not show may join, which fewer literals are objects of. */
    readonly relaxed: Of
    readonly stats: Stats
}

/** The reader of the bodies of a module. */
export type Reader = {
    /** Whether the lowering inlines a function. */
    readonly inlined: (f: FastFunction) => boolean
    readonly value: (st: Reading, v: Value) => Read
    /** What a block yields, and the state after it. */
    readonly block: (st: Reading, b: Block) => readonly [readonly Local[], Reading]
    readonly statement: (st: Reading, s: Statement) => Reading
    readonly sink: (st: Reading, n: Local, code: string) => Reading
    readonly bound: (st: Reading, b: BindingId, n: Local) => Reading
}

/** The groups of literals that are not looked at yet, each with how deep in the fields it is. */
export type Pending = { readonly ss: readonly number[], readonly depth: number, readonly tail: Pending } | null
