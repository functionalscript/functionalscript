/**
 * What the checker typed, kept for the next check of the module: the inline
 * pass and the lifetime pass each check the plain stage that they read, and
 * most of what they would type again is the very term that a check before
 * them typed.
 *
 * A typed body stands for a function of a later module where the body is the
 * same term, by reference, and nothing that a type in it came from has
 * changed: the function's own signature and marks, the sealed types and the
 * constants of every interface and whether the target binds it, the types
 * that the module defines, and the signature or the type of each function and
 * each constant that the body names, which its
 * [facts](../../facts/module.f.js) list. So no pass says what it keeps: a
 * new term is not found here, and the checker types it.
 *
 * Only the types stand. The checker asks every rule of the whole module
 * again, and the last check, of the owned stage, takes nothing from here: it
 * would see a type that wrongly stood.
 *
 * @module
 *
 * @import { Checked, FunctionOf, Module, Signature, Term } from '../../types.ts'
 * @import { Fact, ModuleFacts } from '../../facts/types.ts'
 * @import { StringSet } from '../../../types/string_set/types.ts'
 * @import { Known, Seen, Standing, TypedPart, Typing } from './types.ts'
 */

import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { contains, fromValues } from '../../../types/string_set/module.f.js'

/** A module that no check has typed yet. @type {(module: Module) => Known} */
export const untyped = module => ({ module, typing: null })

/** A function with no body. @type {(f: FunctionOf<unknown>) => Seen} */
const seen = ({ params, result, inline, counts, slot, root, lends, extractsCodeUnits }) =>
    ({ params, result, inline, counts, slot, root, lends, extractsCodeUnits })

/** The typing that a check of `m` leaves, which answered `checked` and `facts`. @type {(m: Module, checked: Checked, facts: ModuleFacts) => Typing} */
export const typingOf = (m, checked, facts) => ({
    imports: m.imports,
    defines: m.defines,
    signatures: m.functions.map(([k, f]) => [k, seen(f)]),
    types: checked.constants.map(([k, { type }]) => [k, type]),
    functions: m.functions.map(([k, { body }], j) => [k, [body, checked.functions[Number(j)][1], facts.functions[Number(j)][1]]]),
    constants: (m.constants ?? []).map(([k, { value }], j) => [k, [value, checked.constants[Number(j)][1].value, facts.constants[Number(j)][1]]]),
})

/** Whether two functions are the same to a caller and to the rules of a body. @type {(a: Seen, b: FunctionOf<unknown>) => boolean} */
const alike = (a, b) => a.params === b.params && a.result === b.result && a.inline === b.inline && a.counts === b.counts
    && a.slot === b.slot && a.root === b.root && a.lends === b.lends && a.extractsCodeUnits === b.extractsCodeUnits

/** Whether what a term of any body may ask is the same: the types of every interface, by its name, its constants', whether the target binds it (a slot keeps an owner only in the target's own `Memory`), and the types that the module defines. @type {(t: Typing, m: Module) => boolean} */
const sameTypes = ({ imports, defines }, m) => defines === m.defines && imports.length === m.imports.length
    && imports.every(([k, i], j) => {
        const [name, now] = m.imports[Number(j)]
        return name === k && now.instructions === i.instructions && now.types === i.types && now.constants === i.constants
    })

/** A function of a module, as one name. @type {(module: string, name: string) => string} */
const named = (module, name) => `${module}.${name}`

/** The functions of a typing's module, and of its interfaces, that `m` has not, or has otherwise. @type {(t: Typing, m: Module) => StringSet} */
const movedFunctions = ({ imports, signatures }, m) => {
    const own = fromEntries(m.functions)
    return fromValues([
        ...signatures.flatMap(([k, s]) => {
            const now = at(k)(own)
            return now !== null && alike(s, now) ? [] : [named('self', k)]
        }),
        ...imports.flatMap(([module, i], j) => {
            const [, { functions }] = m.imports[Number(j)]
            if (functions === i.functions) { return [] }
            /** @type {(readonly [string, Signature])[]} */
            const entries = functions.map(([k, s]) => [k, s])
            const now = fromEntries(entries)
            return i.functions.flatMap(([k, s]) => at(k)(now) === s ? [] : [named(module, k)])
        }),
    ])
}

/** The constants of a typing's module that `m` has not, or has of another type. @type {(t: Typing, m: Module) => StringSet} */
const movedConstants = ({ types }, m) => {
    const own = fromEntries(m.constants ?? [])
    return fromValues(types.flatMap(([k, type]) => at(k)(own)?.type === type ? [] : [k]))
}

/** Whether a fact names nothing that moved. @type {(functions: StringSet, constants: StringSet) => (f: Fact) => boolean} */
const settled = (functions, constants) => f => {
    switch (f[0]) {
        case 'call': { return !contains(named(f[1], f[2]))(functions) }
        case 'code': { return !contains(named('self', f[1]))(functions) }
        case 'constant': { return f[1] !== 'self' || !contains(f[2])(constants) }
        default: { return true }
    }
}

/**
 * What of a typing stands for the module `m`: for each of its functions and
 * its constants, the typed term and its facts, or `null` where the checker
 * has to type it.
 *
 * @type {(typing: Typing | null, m: Module) => Standing}
 */
export const standing = (typing, m) => {
    const values = m.constants ?? []
    if (typing === null || !sameTypes(typing, m)) { return { functions: m.functions.map(() => null), constants: values.map(() => null) } }
    const functions = fromEntries(typing.functions)
    const constants = fromEntries(typing.constants)
    const types = fromEntries(typing.types)
    const moved = movedFunctions(typing, m)
    const settles = settled(moved, movedConstants(typing, m))
    return {
        functions: m.functions.map(([k, f]) => {
            const before = at(k)(functions)
            return before !== null && before[0] === f.body && !contains(named('self', k))(moved) && before[2].every(settles) ? before : null
        }),
        constants: values.map(([k, { type, value }]) => {
            const before = at(k)(constants)
            return before !== null && before[0] === value && at(k)(types) === type && before[2].every(settles) ? before : null
        }),
    }
}

/** The entries of a typing whose terms a module still has, by reference. @type {<T>(parts: readonly (readonly [string, TypedPart<T>])[], now: readonly (readonly [string, Term])[]) => readonly (readonly [string, TypedPart<T>])[]} */
const held = (parts, now) => {
    const terms = fromEntries(now)
    return parts.filter(([k, [t]]) => at(k)(terms) === t)
}

/**
 * A module that a pass made, with what a typing of the module before still
 * has to say of it: the terms that the pass wrote anew are let go, so that
 * the old ones are not held through the passes after it.
 *
 * @type {(typing: Typing, module: Module) => Known}
 */
export const after = (typing, module) => ({
    module,
    typing: {
        ...typing,
        functions: held(typing.functions, module.functions.map(([k, { body }]) => [k, body])),
        constants: held(typing.constants, (module.constants ?? []).map(([k, { value }]) => [k, value])),
    },
})
