/**
 * What a term does, gathered by one walk of it: the functions and the
 * constants that it names, the codes that it takes and calls, its traps and
 * loops, and its string literals. The checker's rules on whole bodies, the
 * `ready` stage of the [pipeline](../pipeline/module.f.js) and the C
 * emitter's `const` and `pure` marks each read the list of facts, not the
 * term again, so a walk is one for all of them, and what a kind of term
 * does is said here once.
 *
 * The facts are of the term alone: what a name stands for is the reader's
 * to look up in the [module's view](../view/module.f.js). So the facts of a
 * body hold as long as the body does, whatever else of the module changes.
 *
 * @module
 *
 * @import { Checked, FunctionOf, Term, Typed, TypedTerm } from '../types.ts'
 * @import { Fact, ModuleFacts, NameFact } from './types.ts'
 */

import { collect, collectTyped } from '../module.f.js'

/** What a term names, each as often as it does, in the order of its terms. @type {(t: Term) => readonly NameFact[]} */
export const namesOf = collect(/** @type {(t: Term) => readonly NameFact[]} */ (t => {
    switch (t[0]) {
        case 'call': case 'constant': { return [[t[0], t[1], t[2]]] }
        case 'code': { return [t] }
        default: { return [] }
    }
}))

/**
 * Whether a typed term is a `match` that calls the kind of the type of its
 * operand: a `match` of a sealed type tests a tag where an arm before its
 * last takes a variant, as the emitter writes it.
 *
 * @type {(t: TypedTerm) => boolean}
 */
export const testsKind = t => t[0] === 'match' && t[1][0][0] === 'sealed' && t[2].slice(0, -1).some(([vs]) => vs.length !== 0)

/** What a typed term does, in the order of its terms. @type {(x: Typed) => readonly Fact[]} */
export const factsOf = collectTyped(/** @type {(x: Typed) => readonly Fact[]} */ (([type, t]) => {
    switch (t[0]) {
        case 'call': case 'constant': { return [[t[0], t[1], t[2]]] }
        case 'code': { return [t] }
        case 'call_ref': {
            const [, callee] = t[1]
            return [callee[0] === 'code' ? ['run', callee[1]] : ['unknown']]
        }
        case 'match': {
            const [of] = t[1]
            return of[0] !== 'sealed' || t[2].length === 1 ? [] : [['kind', of[1], of[2], testsKind(t)]]
        }
        case 'trap': { return [['trap', t[2] === undefined]] }
        case 'loop': { return [['loop']] }
        case 'op': { return t[1] === 'code_bits' ? [['keeps', t[2][0][0]]] : t[1] === 'code_at' ? [['makes', type]] : [] }
        case 'lit': { return typeof t[2] === 'string' ? [['text', type, t[2]]] : [] }
        default: { return [] }
    }
}))

/** What each function and each constant of a module does. @type {(m: { readonly functions: readonly (readonly [string, FunctionOf<Typed>])[], readonly constants: Checked['constants'] }) => ModuleFacts} */
export const moduleFacts = ({ functions, constants }) => ({
    functions: functions.map(([k, { body }]) => [k, factsOf(body)]),
    constants: constants.map(([k, { value }]) => [k, factsOf(value)]),
})

/** The facts of every term of a module: the functions' first, then the constants'. @type {(facts: ModuleFacts) => readonly Fact[]} */
export const allFacts = ({ functions, constants }) => [...functions, ...constants].flatMap(([, facts]) => facts)
