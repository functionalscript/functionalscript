/**
 * The order of a module's constants: whether `init` may evaluate them in
 * their order, each reading only those before it, itself or through the
 * functions that it calls, and the parts of a typed term that tell, which
 * the [checker](../module.f.js) shares.
 *
 * @module
 *
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { ConstantOf, FunctionOf, Interface, Typed, TypedTerm } from '../../types.ts'
 * @import { _Gathered, _Reached, _Uses } from './private.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { fromBottom } from '../../../types/stack_walk/module.f.js'
import { contains, empty as noNames, set } from '../../../types/string_set/module.f.js'
import { inside } from '../../module.f.js'

/** The names of `a`, then those of `b` that `a` does not have. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
export const union = (a, b) => [...a, ...b.filter(x => !a.includes(x))]

/**
 * Whether `only` names some of `variants`, in their order: then each of its
 * names is a variant and, as an interface names its variants once each, none
 * is there twice.
 *
 * @type {(only: readonly string[], variants: readonly string[]) => boolean}
 */
export const inOrder = (only, variants) => {
    let j = 0
    for (const v of variants) { if (v === only[Number(j)]) { j += 1 } }
    return j === only.length
}

/**
 * Whether a typed term is a `match` that calls the kind of the type of its
 * operand: a `match` of a sealed type tests a tag where an arm before its
 * last takes a variant, as the emitter writes it.
 *
 * @type {(t: TypedTerm) => boolean}
 */
export const testsKind = t => t[0] === 'match' && t[1][0][0] === 'sealed' && t[2].slice(0, -1).some(([vs]) => vs.length !== 0)

/**
 * The kind that a typed `match` calls, by its interface and its name, or
 * `null` where it calls none ({@link testsKind}).
 *
 * @type {(imports: OrderedMap<Interface>, t: TypedTerm) => readonly [string, string] | null}
 */
export const kindCall = (imports, t) => {
    if (t[0] !== 'match' || t[1][0][0] !== 'sealed' || !testsKind(t)) { return null }
    const [, module, name] = t[1][0]
    return [module, assertNotNullish(assertNotNullish(assertNotNullish(at(module)(imports)).types.find(([k]) => k === name))[1].kind)]
}

/** What a typed term does itself, without the terms that it holds, added to `before`. @type {(imports: OrderedMap<Interface>, own: string | null, before: _Gathered, t: TypedTerm) => _Gathered} */
const gatherOne = (imports, own, before, t) => {
    const { reads, calls, codes } = before
    /** @type {(f: string) => _Gathered} */
    const calling = f => ({ ...before, calls: { top: f, rest: calls } })
    switch (t[0]) {
        case 'constant': { return t[1] === 'self' ? { ...before, reads: { top: t[2], rest: reads } } : before }
        case 'call': { return t[1] === 'self' ? calling(t[2]) : before }
        case 'call_ref': {
            const [, callee] = t[1]
            return callee[0] === 'code' ? calling(callee[1]) : { ...before, unresolved: true }
        }
        case 'code': { return { ...before, codes: { top: t[1], rest: codes } } }
        default: {
            const kind = kindCall(imports, t)
            return kind !== null && kind[0] === own ? calling(kind[1]) : before
        }
    }
}

/**
 * What a typed term does, added to what the terms before it do. A
 * `call_ref` of a known `code(f)` counts as a call of `f`; `code(f)` alone
 * does not. A `match` of a type that the module defines, `own`, calls its
 * kind where it tests a tag.
 *
 * @type {(imports: OrderedMap<Interface>, own: string | null) => (before: _Gathered, x: Typed) => _Gathered}
 */
const gather = (imports, own) => (before, [, t]) => inside(t).reduce(gather(imports, own), gatherOne(imports, own, before, t))

/** What a term does before any of it is walked. @type {_Gathered} */
const nothing = { reads: null, calls: null, codes: null, unresolved: false }

/** What a typed term does. @type {(imports: OrderedMap<Interface>, own: string | null, x: Typed) => _Uses} */
const usesOf = (imports, own, x) => {
    const { reads, calls, codes, unresolved } = gather(imports, own)(nothing, x)
    return { reads: fromBottom(reads), calls: fromBottom(calls), codes: fromBottom(codes), unresolved }
}

/**
 * A walk from a term through the functions that it may run, `bodies` of
 * which says what each does, past the ones that `before` already reached:
 * what is reached after it, and the constants that it is the first to read.
 * An unresolved code value may run each function of `taken`.
 *
 * @type {(bodies: OrderedMap<_Uses>, taken: readonly string[]) => (before: _Reached, from: _Uses) => readonly [after: _Reached, first: readonly string[]]}
 */
const reach = (bodies, taken) => (before, from) => {
    let constants = before.constants
    let functions = before.functions
    let unresolved = before.unresolved
    /** @type {Stack<string>} */
    let first = null
    /** @type {Stack<_Uses>} */
    let pending = { top: from, rest: null }
    while (pending !== null) {
        /** @type {_Uses} */
        const uses = pending.top
        pending = pending.rest
        for (const c of uses.reads) {
            if (!contains(c)(constants)) {
                constants = set(c)(constants)
                first = { top: c, rest: first }
            }
        }
        const runs = uses.unresolved && !unresolved ? [...uses.calls, ...taken] : uses.calls
        unresolved = unresolved || uses.unresolved
        for (const f of runs) {
            if (!contains(f)(functions)) {
                functions = set(f)(functions)
                pending = { top: assertNotNullish(at(f)(bodies)), rest: pending }
            }
        }
    }
    return [{ constants, functions, unresolved }, fromBottom(first)]
}

/** Nothing reached. @type {_Reached} */
const start = { constants: noNames, functions: noNames, unresolved: false }

/**
 * Each constant that `init` may read before it evaluates it, once, by the
 * first one whose term reads it, itself or through the functions that it
 * calls: a constant that is not guarded, at its place or after it. `foreign`
 * says whether an import gives the module a code.
 *
 * The terms are walked in the order of `init`, and a function that one of
 * them reaches is not walked again: what it reads was read there first, and
 * a constant is read too early by any term where its first reader is not
 * after it. So the walk takes each function once, for all the constants.
 *
 * @type {(imports: OrderedMap<Interface>, own: string | null, foreign: boolean, constants: readonly (readonly [string, ConstantOf<Typed>])[], functions: readonly (readonly [string, FunctionOf<Typed>])[]) => readonly (readonly [string, string])[]}
 */
export const lateReads = (imports, own, foreign, constants, functions) => {
    const terms = constants.map(([k, { value }]) => /** @type {const} */ ([k, usesOf(imports, own, value)]))
    const bodies = functions.map(([f, { body }]) => /** @type {const} */ ([f, usesOf(imports, own, body)]))
    // An unresolved code value may run any function whose code the module
    // takes, `code(f)`, since only such a code reaches the table's index of
    // `code_bits` and back through `code_at`: in an initializer and in any
    // function body, take each of them as a callee, beside the ones that it
    // calls itself. An import that answers a code, or whose constant is a
    // code, may give one that the module never takes, so then it may run any
    // of the module's functions.
    const taken = foreign ? functions.map(([f]) => f) : [...terms, ...bodies].flatMap(([, { codes }]) => codes)
    const walk = reach(fromEntries(bodies), taken)
    // A guarded constant is before every term, so no read of it is early.
    const places = fromEntries(constants.map(([k, { guarded }], j) => /** @type {const} */ ([k, guarded === true ? -1 : j])))
    /** @type {readonly [_Reached, Stack<readonly [string, string]>]} */
    const none = [start, null]
    const [, late] = terms.reduce(([before, found], [k, uses], j) => {
        const [after, first] = walk(before, uses)
        /** @type {Stack<readonly [string, string]>} */
        const more = first.reduce((/** @type {Stack<readonly [string, string]>} */ r, c) => assertNotNullish(at(c)(places)) >= j ? { top: /** @type {const} */ ([k, c]), rest: r } : r, found)
        return /** @type {const} */ ([after, more])
    }, none)
    return fromBottom(late)
}

/**
 * Why `init` may not evaluate the constants in their order, or `null` where
 * it may: the term of each reads only the constants before it, itself or
 * through the functions that it calls, or ones that are guarded, whose
 * read traps until `init` evaluates them.
 *
 * @type {(imports: OrderedMap<Interface>, own: string | null, foreign: boolean, constants: readonly (readonly [string, ConstantOf<Typed>])[], functions: readonly (readonly [string, FunctionOf<Typed>])[]) => string | null}
 */
export const unordered = (imports, own, foreign, constants, functions) => {
    const late = lateReads(imports, own, foreign, constants, functions)[0]
    return late === undefined ? null : `${late[0]}: ${late[1]} is read before init evaluates it`
}
