import type { Type } from '../types.ts'

/**
 * What one term does, but for the terms inside it, where it does more than
 * compute from its parts:
 *
 * - `call` and `constant` name a function and a constant of a module, `self`
 *   for the module's own, and `code` a function of the module's own whose
 *   code the term takes as a value;
 * - `run` is a `call_ref` of a known code, `code(f)`, which runs `f`, and
 *   `unknown` a `call_ref` of any other code value;
 * - `kind` is a `match` of a sealed type, by its module and its name, that
 *   has an arm to pick: `tests` says whether an arm before the last takes a
 *   variant, so that the match asks the type's kind;
 * - `trap` says whether the trap has no mark, so that it is a failure of the
 *   function;
 * - `loop` is a loop, which may not end;
 * - `keeps` is a `code_bits` of a code of the type, and `makes` a `code_at`
 *   that answers one;
 * - `text` is a string literal of the type.
 */
export type Fact =
    | NameFact
    | readonly ['run', f: string]
    | readonly ['unknown']
    | KindFact
    | readonly ['trap', fails: boolean]
    | readonly ['loop']
    | readonly ['keeps', Type]
    | readonly ['makes', Type]
    | readonly ['text', Type, string]

/** A `match` of a sealed type, and whether it asks the type's kind. */
export type KindFact = readonly ['kind', module: string, type: string, tests: boolean]

/** What a term names, which it tells before it has a type too. */
export type NameFact =
    | readonly ['call', module: string, name: string]
    | readonly ['constant', module: string, name: string]
    | readonly ['code', f: string]

/** What the terms of a name do, each by the facts of the terms in it, in their order. */
export type FactsOf = readonly (readonly [name: string, readonly Fact[]])[]

/** What the terms of a module do: each function's body and each constant's value, in the module's order. */
export type ModuleFacts = {
    readonly functions: FactsOf
    readonly constants: FactsOf
}
