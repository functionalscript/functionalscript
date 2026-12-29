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
 * @import { Step } from '../../../pipeline/types.ts'
 * @import { Module } from '../../../types.ts'
 * @import { Providers } from '../../composition/types.ts'
 */

import { error, ok } from '../../../../types/result/module.f.js'
import { guardLate } from '../../../check/module.f.js'
import { inline } from '../../../inline/module.f.js'
import { through } from '../../../pipeline/module.f.js'
import { records } from '../../../records/module.f.js'
import { literals } from '../../literals/module.f.js'
import { whole } from '../../whole/module.f.js'
import { lendReads, link, linkAny, linkBrackets, linkHeap, linkString, nameHost, rootConstants } from '../module.f.js'

/** The steps that link the modules of the runtime: those that hold values, then the Heap; and what follows them in every chain but `guardLate`. @type {(selected: Providers) => { readonly valueModules: readonly Step<Module>[], readonly heapModules: readonly Step<Module>[], readonly last: readonly Step<Module>[] }} */
const shared = selected => ({
    valueModules: [
        ['any', linkAny(selected.any)],
        ['string', linkString(selected.string)],
    ],
    heapModules: [
        ['heap', linkHeap(selected.heap)],
        ['brackets', linkBrackets],
    ],
    last: [
        ['inline', inline],
        ['nameHost', m => ok(nameHost(m))],
    ],
})

/**
 * The steps that link a program over L1: `selected` are the modules of
 * the runtime, and `arrays` is whether a constant that may hold an array
 * of the IR heap is rooted too.
 *
 * @type {(l1: Module, selected: Providers, arrays: boolean) => readonly Step<Module>[]}
 */
export const programSteps = (l1, selected, arrays) => {
    const { valueModules, heapModules, last } = shared(selected)
    return [
        ['link', link(l1)],
        ['records', m => ok(records('l1.get')(m))],
        ['literals', m => ok(literals(m))],
        ['whole', m => ok(whole(m))],
        ['rootConstants', m => rootConstants(m, arrays)],
        ...valueModules,
        ['lendReads', m => ok(lendReads(m))],
        ...heapModules,
        ['guardLate', guardLate],
        ...last,
    ]
}

/** The steps that link a module with no L1, alone: each of its constants that may hold a function or a block is rooted. @type {(selected: Providers) => readonly Step<Module>[]} */
export const aloneSteps = selected => {
    const { valueModules, heapModules, last } = shared(selected)
    return [
        ['rootConstants', m => rootConstants(m, true)],
        ...valueModules,
        ...heapModules,
        ...last,
    ]
}

/** A module through every step, or the refusal of the first step that refuses it, as that step's own text. @type {(steps: readonly Step<Module>[]) => (m: Module) => Result<Module, string>} */
export const linkedBy = steps => m => {
    const [tag, value] = through(steps, ok(m))
    if (tag === 'ok') { return ok(value) }
    const [, reason] = value
    return error(reason)
}
