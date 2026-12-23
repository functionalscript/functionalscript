/**
 * The order of a module's constants: whether `init` may evaluate them in
 * their order, each reading only those before it, itself or through the
 * functions that it calls, and the parts of a typed term that tell, which
 * the [checker](../module.f.js) shares.
 *
 * @module
 *
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { ConstantOf, FunctionOf, Interface, Typed, TypedTerm } from '../../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { inside } from '../../module.f.js'

/** The names of `a`, then those of `b` that `a` does not have. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
export const union = (a, b) => [...a, ...b.filter(x => !a.includes(x))]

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

/**
 * The module's constants that a typed term reads itself, and the module's
 * functions that it calls, each once. A `call_ref` of a known `code(f)`
 * counts as a call of `f`; `code(f)` alone does not. A `match` of a type
 * that the module defines, `own`, calls its kind where it tests a tag.
 *
 * @type {(imports: OrderedMap<Interface>, own: string | null) => (x: Typed) => readonly [readonly string[], readonly string[]]}
 */
const uses = (imports, own) => ([, t]) => {
    const known = t[0] === 'call_ref' && t[1][1][0] === 'code' ? t[1][1][1] : null
    const kind = kindCall(imports, t)
    /** @type {readonly [readonly string[], readonly string[]]} */
    const start = t[0] === 'constant' && t[1] === 'self' ? [[t[2]], []]
        : t[0] === 'call' && t[1] === 'self' ? [[], [t[2]]]
        : known !== null ? [[], [known]]
        : kind !== null && kind[0] === own ? [[], [kind[1]]]
        : [[], []]
    return inside(t).reduce(([cs, fs], x) => {
        const [c, f] = uses(imports, own)(x)
        return [union(cs, c), union(fs, f)]
    }, start)
}

/** Whether a typed term has a `call_ref` whose callee is not a known `code(f)`. @type {(x: Typed) => boolean} */
const unresolvedCallRef = ([, t]) =>
    (t[0] === 'call_ref' && t[1][1][0] !== 'code') || inside(t).some(unresolvedCallRef)

/** The functions of the module's own whose code value a typed term takes, `code(f)`. @type {(x: Typed) => readonly string[]} */
const codesTaken = ([, t]) => t[0] === 'code' ? [t[1]] : inside(t).flatMap(codesTaken)

/**
 * The module's constants that each function reads, itself or through the
 * functions that it calls: what its body reads, then what those read, again
 * until no function reads more.
 *
 * @type {(direct: readonly (readonly [string, readonly [readonly string[], readonly string[]]])[]) => OrderedMap<readonly string[]>}
 */
const readings = direct => {
    /** @type {(current: OrderedMap<readonly string[]>) => OrderedMap<readonly string[]>} */
    const grow = current => {
        /** @type {(f: string) => readonly string[]} */
        const of = f => assertNotNullish(at(f)(current))
        const next = fromEntries(direct.map(([f, [, fs]]) => /** @type {const} */ ([f, fs.reduce((r, g) => union(r, of(g)), of(f))])))
        return direct.every(([f]) => assertNotNullish(at(f)(next)).length === of(f).length) ? current : grow(next)
    }
    return grow(fromEntries(direct.map(([f, [cs]]) => /** @type {const} */ ([f, cs]))))
}

/**
 * Each constant that `init` may read before it evaluates it, by the one
 * whose term reads it, itself or through the functions that it calls: a
 * constant that is not guarded, at its place or after it. `foreign` says
 * whether an import gives the module a code.
 *
 * @type {(imports: OrderedMap<Interface>, own: string | null, foreign: boolean, constants: readonly (readonly [string, ConstantOf<Typed>])[], functions: readonly (readonly [string, FunctionOf<Typed>])[]) => readonly (readonly [string, string])[]}
 */
export const lateReads = (imports, own, foreign, constants, functions) => {
    // An unresolved code value may run any function whose code the module
    // takes, `code(f)`, since only such a code reaches the table's index of
    // `code_bits` and back through `code_at`: in an initializer and in any
    // function body, take each of them as a callee, beside the ones that it
    // calls itself, so readings grow. An import that answers a code, or
    // whose constant is a code, may give one that the module never takes, so
    // then it may run any of the module's functions.
    const all = foreign ? functions.map(([f]) => f) : [...constants.map(([, { value }]) => value), ...functions.map(([, { body }]) => body)]
        .reduce((/** @type {readonly string[]} */ r, x) => union(r, codesTaken(x)), [])
    /** @type {(x: Typed) => readonly [readonly string[], readonly string[]]} */
    const deps = x => {
        const [cs, fs] = uses(imports, own)(x)
        return [cs, unresolvedCallRef(x) ? union(fs, all) : fs]
    }
    const reading = readings(functions.map(([f, { body }]) => /** @type {const} */ ([f, deps(body)])))
    const names = constants.map(([k]) => k)
    const guarded = constants.flatMap(([k, { guarded }]) => guarded === true ? [k] : [])
    return constants.flatMap(([k, { value: e }], j) => {
        const [cs, fs] = deps(e)
        return fs.reduce((r, f) => union(r, assertNotNullish(at(f)(reading))), cs)
            .flatMap(c => names.indexOf(c) >= j && !guarded.includes(c) ? [/** @type {const} */ ([k, c])] : [])
    })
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
