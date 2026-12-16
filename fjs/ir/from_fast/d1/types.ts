/**
 * Types of D1 in shadow mode: the facts of a module, the solver's state,
 * and the report.
 *
 * @module
 */

import type { Entry, Value } from '../../../js/ast/types.ts'
import type { OrderedMap } from '../../../types/ordered_map/types.ts'

/** What a field of a literal shows of its value where the literal stands. */
export type Kind = 'number' | 'string' | 'boolean' | 'bigint' | 'null' | 'undefined' | 'site' | 'unknown'

/** Why a site must be an object of `any`. A sink's code ends in `:direct` where the literal itself stands there. */
export type Reason = string

/**
 * A fact of a module:
 * - a site: its id, its function, its named fields in order, what each shows, whether it has only named fields,
 *   its literal, by which the lowering's decision for it is found, the path of FAST of that literal, and its
 *   context (`''`: the root);
 * - a copy of a node's values into another;
 * - a load of a field of what a node holds (`null`: a computed key) into a node;
 * - a sink, where a value must be one of `any`;
 * - a demand for the body of a function (by its key) in a context, which `factsOf` replaces by those facts.
 */
export type Fact =
    | readonly ['site', string, string, readonly string[], readonly Kind[], boolean, readonly Entry<Value>[], string, string]
    | readonly ['copy', string, string]
    | readonly ['load', string, string | null, string]
    | readonly ['sink', string, Reason, string]
    | readonly ['demand', string, string]

export type Solved = {
    /** Each node's points-to set, sorted; `⊤` for something unknown. */
    readonly pts: OrderedMap<readonly string[]>
    /** For `site@node`, the node it first came from. */
    readonly from: OrderedMap<string>
    /** Each site's named fields. */
    readonly slots: OrderedMap<readonly string[]>
    readonly steps: number
    readonly rounds: number
    readonly nodes: number
    readonly edges: number
    readonly exhausted: boolean
}

export type SiteReport = {
    readonly site: string
    readonly fn: string
    readonly context: string
    /** The path of FAST of the site's literal: one for all its contexts. */
    readonly literal: string
    readonly keys: readonly string[]
    readonly proposed: 'product' | 'object'
    readonly reason: Reason | null
    readonly node: string | null
    readonly label: string | null
}

export type Report = {
    readonly sites: readonly SiteReport[]
    readonly decideRounds: number
}
