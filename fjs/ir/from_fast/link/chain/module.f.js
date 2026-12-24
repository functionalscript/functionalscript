/**
 * The linking chain: the steps that make a whole program of the module
 * that the lowering made, in their one order, each with its name, as the
 * [pass pipeline](../../../pipeline/module.f.js) names the stages that
 * follow them. The lowering runs the chain inside each of its rounds.
 *
 * The steps of a program ({@link programSteps}), and why each stands where
 * it does:
 *
 * 1. `link` puts in L1's bodies that the program reaches.
 * 2. `records` splits the objects that a function only reads back into
 *    locals. It names L1's `get`, so it follows `link`.
 * 3. `literals` makes each boxed number literal once, as a constant of
 *    the module, still boxed by a call of Any's interface.
 * 4. `whole` asks for an array or an object of a known, small number of
 *    items at once, in place of one push for each.
 * 5. `rootConstants` roots, at `init`, each constant that may hold a block
 *    of the IR heap. It comes before `any`, which brings the function that
 *    roots.
 * 6. `any` links Any's module, so that scalar operations and the heap's
 *    values are the program's own.
 * 7. `string` links String's heap path.
 * 8. `lendReads` marks L1's reads of a member as lending what they answer,
 *    where Any's and String's functions that they answer from, both linked
 *    by then, lend it.
 * 9. `heap` links the Heap.
 * 10. `brackets` wraps each entry that a host calls in the Heap's `enter`
 *     and `leave`. It follows `heap`, whose functions it calls.
 * 11. `guardLate` guards each constant that a function may read before
 *     `init` sets it.
 * 12. `inline` copies the calls that a hint asks for. It is after every
 *     step that links a module, so that it sees each body.
 * 13. `nameHost` names what the host gives as the contract does.
 *
 * A module with no L1, linked alone ({@link aloneSteps}), has the steps
 * from `rootConstants` on, with no `guardLate`: a lowering with no L1
 * makes no function a value, so no constant of what it made is read
 * before `init` sets it, and a module that an author wrote with such a
 * read is refused here, by the step that first types it, which is
 * stricter than a guard that traps when the program runs.
 *
 * A refusal is the step's own text: the chain adds nothing to it.
 *
 * @module
 *
 * @import { Result } from '../../../../types/result/types.ts'
 * @import { Split } from '../../../split/types.ts'
 * @import { SplitStep } from '../../../pipeline/types.ts'
 * @import { Known } from '../../../check/typing/types.ts'
 * @import { Module } from '../../../types.ts'
 * @import { Providers } from '../../composition/types.ts'
 */

import { ok } from '../../../../types/result/module.f.js'
import { guardKnownSplit } from '../../../check/module.f.js'
import { untyped } from '../../../check/typing/module.f.js'
import { inlineKnownSplit } from '../../../inline/module.f.js'
import { any } from '../../../l0/module.f.js'
import { recordsSplit } from '../../../records/module.f.js'
import { done, settleSplit, splitOk, splitThen } from '../../../split/module.f.js'
import { literalsSplit } from '../../literals/module.f.js'
import { wholeSplit } from '../../whole/module.f.js'
import { lendReads, linkAnySplit, linkBracketsSplit, linkHeapSplit, linkSplit, linkStringSplit, nameHost, rootConstants } from '../module.f.js'

/** A step over the module alone, before any check has typed it. @type {(step: SplitStep<Module>) => SplitStep<Known>} */
const plain = ([stage, run]) => [stage, ({ module }) => splitOk(m => done(ok(untyped(m))), run(module))]

/** The parts of a step that refuses nothing. @type {(split: (m: Module) => Split<Module>) => (m: Module) => Split<Result<Module, string>>} */
const total = split => m => splitThen(x => done(ok(x)), split(m))

/** The steps that link the modules of the runtime: those that hold values, then the Heap; and what follows them in every chain but `guardLate`. @type {(selected: Providers) => { readonly valueModules: readonly SplitStep<Module>[], readonly heapModules: readonly SplitStep<Module>[], readonly last: readonly SplitStep<Known>[] }} */
const shared = selected => ({
    valueModules: [
        ['any', linkAnySplit(selected.any)],
        ['string', linkStringSplit(selected.string)],
    ],
    heapModules: [
        ['heap', linkHeapSplit(selected.heap)],
        ['brackets', linkBracketsSplit],
    ],
    last: [
        ['inline', inlineKnownSplit],
        ['nameHost', ({ module, typing }) => done(ok({ module: nameHost(module), typing }))],
    ],
})

/**
 * The steps that link a program over L1: `selected` are the modules of
 * the runtime, and `arrays` is whether a constant that may hold an array
 * of the IR heap is rooted too.
 *
 * @type {(l1: Module, selected: Providers, arrays: boolean) => readonly SplitStep<Known>[]}
 */
export const programSteps = (l1, selected, arrays) => {
    const { valueModules, heapModules, last } = shared(selected)
    /** @type {readonly SplitStep<Module>[]} */
    const linking = [
        ['link', linkSplit(l1)],
        ['records', total(recordsSplit('l1.get', any))],
        ['literals', total(literalsSplit)],
        ['whole', total(wholeSplit)],
        ['rootConstants', m => done(rootConstants(m, arrays))],
        ...valueModules,
        ['lendReads', m => done(ok(lendReads(m)))],
        ...heapModules,
    ]
    return [...linking.map(plain), ['guardLate', ({ module }) => guardKnownSplit(module)], ...last]
}

/** The steps that link a module with no L1, alone: each of its constants that may hold a function or a block is rooted. @type {(selected: Providers) => readonly SplitStep<Known>[]} */
export const aloneSteps = selected => {
    const { valueModules, heapModules, last } = shared(selected)
    /** @type {readonly SplitStep<Module>[]} */
    const linking = [['rootConstants', m => done(rootConstants(m, true))], ...valueModules, ...heapModules]
    return [...linking.map(plain), ...last]
}

/** A module through every step, with what the last check typed of it, or the refusal of the first step that refuses it, as that step's own text. @type {(steps: readonly SplitStep<Known>[]) => (m: Module) => Split<Result<Known, string>>} */
export const linkedSplit = steps => m => steps.reduce((r, [, run]) => splitOk(run, r), /** @type {Split<Result<Known, string>>} */ (done(ok(untyped(m)))))

/** {@link linkedSplit}, one part after another. @type {(steps: readonly SplitStep<Known>[]) => (m: Module) => Result<Known, string>} */
export const linkedBy = steps => m => settleSplit(linkedSplit(steps)(m))
