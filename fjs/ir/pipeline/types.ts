/**
 * The types of the [pass pipeline](./module.f.js).
 *
 * @module
 */

import type { Result } from '../../types/result/types.ts'
import type { Checked, Module } from '../types.ts'
import type { Split } from '../split/types.ts'
import type { ModuleFacts } from '../facts/types.ts'
import type { Codes } from './codes/types.ts'
import type { Literals } from './literals/types.ts'

/** The build that a caller asks for. It has no defaults: a caller names a whole profile. */
export type Profile = {
    /** The emitter that reads what the chain answers. */
    readonly target: 'c' | 'wasm'
    /** Whether the tests that lead only to an assumed trap are taken away, as a release build does. */
    readonly assumed: boolean
    /** Whether a hook hinted `always` is copied into each of its calls, or called. */
    readonly hooks: 'copy' | 'call'
}

/** A step of the chain that keeps the form of the module: the stage's name, and what it does. */
export type Step<T> = readonly [stage: string, run: (m: T) => Result<T, string>]

/** A {@link Step} in the parts of its work. */
export type SplitStep<T> = readonly [stage: string, run: (m: T) => Split<Result<T, string>>]

/** Why a stage refuses a module: the stage's name, and its reason. */
export type Refusal = readonly [stage: string, reason: string]

/** What an emitter reads: the module after every stage of a profile. */
export type Ready = {
    /** The profile whose chain made it. */
    readonly profile: Profile
    /** The stages that made it, in their order. */
    readonly stages: readonly string[]
    /** The module after the last of them. */
    readonly module: Checked
    /** What each body and each constant's value of that module does. */
    readonly facts: ModuleFacts
    /** The module's string literals and the data segment that holds them, which every emitter reads here. */
    readonly literals: Literals
    /** The module's table of codes: the functions whose code a term takes, each with its slot. */
    readonly codes: Codes
}

/** The chain of a profile: the stages in their order, each with its name. */
export type Chain = {
    /** The steps before the checker. */
    readonly plain: readonly Step<Module>[]
    /** The checker, after which every term has its type. */
    readonly check: readonly [stage: string, run: (m: Module) => Result<Checked, string>]
    /** The steps after the checker, which it does not see: each is trusted to keep the module sound. */
    readonly typed: readonly Step<Checked>[]
    /** The last stage, which answers what an emitter reads. */
    readonly ready: readonly [stage: string, run: (m: Checked) => Result<Ready, string>]
}

/** A {@link Chain} whose stages say their work in parts. */
export type SplitChain = {
    readonly plain: readonly SplitStep<Module>[]
    readonly check: readonly [stage: string, run: (m: Module) => Split<Result<Checked, string>>]
    readonly typed: readonly SplitStep<Checked>[]
    readonly ready: readonly [stage: string, run: (m: Checked) => Split<Result<Ready, string>>]
}
