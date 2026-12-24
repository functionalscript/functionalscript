/**
 * The pass pipeline: the one chain of stages between a module that the
 * lowering made, or that a runtime module's author wrote, and what an
 * emitter reads ([pass-pipeline.md](../../../doc/sasha-gil/ir/pass-pipeline.md)).
 * Every caller reads the chain from here, so none writes an order of its
 * own, and a stage cannot be left out of one build alone.
 *
 * A {@link Profile} says which build is asked for, with no defaults. The
 * chain of a profile is data ({@link Chain}): the stages in their order,
 * each with its name. A caller with no effects folds it
 * ({@link readyOf}); a driver runs the same steps one by one, with what
 * it says and gives back between them.
 *
 * The stages, and why each stands where it does:
 *
 * 1. `lifetime` writes each `dup` and `drop`, the calls of hooks among
 *    them. A module whose author wrote those has no such stage
 *    ({@link ownedChainOf}).
 * 2. `check` types every term and checks what `lifetime` wrote. Every
 *    stage after it reads types, and is not checked again.
 * 3. `assume`, in a release build, takes away the tests that lead only
 *    to an assumed trap. It reads the marks of a checked module, and it
 *    comes before `hooks`, so that no test is copied only to be taken
 *    away.
 * 4. `hooks`, where the profile copies them, writes the body of each
 *    hook hinted `always` in place of its calls. It follows `lifetime`,
 *    which writes those calls, and `check`, which takes a hook only as a
 *    call.
 * 5. `ready` answers what an emitter reads: the module, and what every
 *    emitter prepares in the same way, which is the
 *    [string literals and their data segment](./literals/module.f.js) and
 *    the [table of codes](./codes/module.f.js). It is last: `assume`
 *    takes literals away, and `hooks` copies them.
 *
 * A build that bounds the size of each function runs the chain once a
 * round: the [budget rounds](./rounds/module.f.js) say what each round
 * lowers again and what follows it.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { Checked, Module } from '../types.ts'
 * @import { Typing } from '../check/typing/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Chain, Profile, Ready, Refusal, SplitChain, SplitStep, Step } from './types.ts'
 */

import { error, ok, okThen } from '../../types/result/module.f.js'
import { assumeSplit } from '../assume/module.f.js'
import { checkSplit } from '../check/module.f.js'
import { allFacts, moduleFacts } from '../facts/module.f.js'
import { inlineHooks } from '../inline/module.f.js'
import { lifetimeSplit } from '../lifetime/module.f.js'
import { done, settleSplit, splitThen } from '../split/module.f.js'
import { codesIn } from './codes/module.f.js'
import { literalsIn } from './literals/module.f.js'

// ── the profiles ──────────────────────────────────────────────────────────────

/** A release build as C: the C compiler inlines the hooks that it will. @type {Profile} */
export const cRelease = { target: 'c', assumed: true, hooks: 'call' }

/** A build as C that keeps the tests that the runtime makes of its own data. @type {Profile} */
export const cChecked = { target: 'c', assumed: false, hooks: 'call' }

/** A release build as WASM. @type {Profile} */
export const wasmRelease = { target: 'wasm', assumed: true, hooks: 'copy' }

/** A build as WASM that keeps the tests that the runtime makes of its own data. @type {Profile} */
export const wasmChecked = { target: 'wasm', assumed: false, hooks: 'copy' }

// ── the chain ─────────────────────────────────────────────────────────────────

/** @type {(typing: Typing | null) => SplitStep<Module>} */
const lifetimeStep = typing => ['lifetime', module => lifetimeSplit({ module, typing })]

/** @type {SplitStep<Checked>} */
const assumeStep = ['assume', m => splitThen(x => done(ok(x)), assumeSplit(m))]

/** @type {SplitStep<Checked>} */
const hooksStep = ['hooks', m => done(ok(inlineHooks(m)))]

/** The steps after the checker that a profile asks for. @type {(profile: Profile) => readonly SplitStep<Checked>[]} */
const typedOf = ({ assumed, hooks }) => [...(assumed ? [assumeStep] : []), ...(hooks === 'copy' ? [hooksStep] : [])]

/** The names of the stages of a chain of the steps `plain` and `typed`, in their order. @type {(plain: readonly (readonly [string, unknown])[], typed: readonly (readonly [string, unknown])[]) => readonly string[]} */
const named = (plain, typed) => [...plain.map(([stage]) => stage), 'check', ...typed.map(([stage]) => stage), 'ready']

/** The chain of a profile after the steps `plain`. @type {(plain: readonly SplitStep<Module>[]) => (profile: Profile) => SplitChain} */
const chain = plain => profile => {
    const typed = typedOf(profile)
    const stages = named(plain, typed)
    return { plain, check: ['check', checkSplit], typed, ready: ['ready', module => {
        const facts = moduleFacts(module)
        const all = allFacts(facts)
        return done(ok({ profile, stages, module, facts, literals: literalsIn(module, all), codes: codesIn(module, all) }))
    }] }
}

/** A step whose parts are computed one after the other. @type {<A, B>(step: readonly [string, (m: A) => Split<Result<B, string>>]) => readonly [string, (m: A) => Result<B, string>]} */
const settledStep = ([name, run]) => [name, m => settleSplit(run(m))]

/** A chain whose stages compute their parts one after the other. @type {(c: SplitChain) => Chain} */
const settledChain = ({ plain, check, typed, ready }) => ({ plain: plain.map(settledStep), check: settledStep(check), typed: typed.map(settledStep), ready: settledStep(ready) })

/**
 * {@link chainOf} with each stage in its parts, for a driver that picks who
 * computes them. `typing` is what the last check before the chain typed,
 * where the driver has it: `lifetime` types the rest.
 *
 * @type {(profile: Profile, typing: Typing | null) => SplitChain}
 */
export const splitChainOf = (profile, typing) => chain([lifetimeStep(typing)])(profile)

/** The chain of a profile for a module with no `dup` and no `drop` written, as the lowering makes one. @type {(profile: Profile) => Chain} */
export const chainOf = profile => settledChain(splitChainOf(profile, null))

/** The chain of {@link ownedChainOf}, each stage in its parts. */
const ownedSplitChainOf = chain([])

/** The chain of a profile for a module whose author wrote each `dup` and `drop`: it has no `lifetime` stage. @type {(profile: Profile) => Chain} */
export const ownedChainOf = profile => settledChain(ownedSplitChainOf(profile))

/** The names of a chain's stages, in their order. @type {(c: Chain) => readonly string[]} */
export const stagesOf = ({ plain, typed }) => named(plain, typed)

// ── the fold ──────────────────────────────────────────────────────────────────

/** What a stage answers, its refusal with the stage's name. @type {<T>(stage: string, r: Result<T, string>) => Result<T, Refusal>} */
const under = (stage, r) => {
    const [tag, value] = r
    return tag === 'error' ? error([stage, value]) : ok(value)
}

/** The steps `steps` in their order over `first`, up to the first that refuses. @type {<T>(steps: readonly Step<T>[], first: Result<T, Refusal>) => Result<T, Refusal>} */
export const through = (steps, first) => steps.reduce((r, [stage, step]) => {
    const [tag, value] = r
    return tag === 'error' ? r : under(stage, step(value))
}, first)

/**
 * A module through every stage of a chain: what an emitter reads, or the
 * refusal of the first stage that refuses, with the stage's name apart,
 * for a caller that sorts refusals by their stage.
 *
 * @type {(c: Chain) => (m: Module) => Result<Ready, Refusal>}
 */
export const staged = ({ plain, check: [checking, checker], typed, ready: [last, finish] }) => {
    const checkedOf = okThen(/** @type {(m: Module) => Result<Checked, Refusal>} */ (m => under(checking, checker(m))))
    const finished = okThen(/** @type {(m: Checked) => Result<Ready, Refusal>} */ (m => under(last, finish(m))))
    return m => finished(through(typed, checkedOf(through(plain, ok(m)))))
}

/**
 * {@link staged}, its refusal as one text, `stage: reason`.
 *
 * @type {(c: Chain) => (m: Module) => Result<Ready, string>}
 */
export const run = c => {
    const stagedOf = staged(c)
    return m => {
        const [tag, value] = stagedOf(m)
        if (tag === 'ok') { return ok(value) }
        const [stage, reason] = value
        return error(`${stage}: ${reason}`)
    }
}

/** {@link run} of a profile's chain, for a module with no `dup` and no `drop` written. @type {(profile: Profile) => (m: Module) => Result<Ready, string>} */
export const readyOf = profile => run(chainOf(profile))

/** {@link run} of a profile's chain, for a module whose author wrote each `dup` and `drop`. @type {(profile: Profile) => (m: Module) => Result<Ready, string>} */
export const ownedReadyOf = profile => run(ownedChainOf(profile))
