/**
 * The agreement of a module's imports with what binds them: an interface
 * of the target's instructions is the reference `Memory`, or a part of
 * it, and the imports of one ABI and one name are one value of the host,
 * of one signature and one way of counting, as the reference `Ref` says.
 * The reference interfaces are a parameter ({@link Reference}): the rules
 * name no runtime, and the checker gives them the one that it holds to
 * ([aspects.md](../../../../doc/sasha-gil/ir/aspects.md), G1).
 *
 * @module
 *
 * @import { Interface, Signature, Type } from '../../types.ts'
 * @import { View } from '../../view/types.ts'
 * @import { Reference } from './types.ts'
 */

import { at } from '../../../types/ordered_map/module.f.js'
import { equal, isOwn } from '../../module.f.js'
import { show } from '../../print/module.f.js'

/** A signature, as the messages show it. @type {(s: Signature) => string} */
const shown = ({ params, result }) => `(${params.map(p => `${isOwn(p) ? 'own ' : ''}${p[0]}: ${show(p[1])}`).join(', ')}) -> ${show(result)}`

/** Whether two signatures take the same parameters, each owned or borrowed alike, and answer the same result. @type {(a: Signature, b: Signature) => boolean} */
export const sameShape = (a, b) => a.params.length === b.params.length
    && a.params.every((p, k) => equal(p[1], b.params[Number(k)][1]) && isOwn(p) === isOwn(b.params[Number(k)]))
    && equal(a.result, b.result)

/** A signature with its marks, as the messages show it: what it gives back, and whether it may fail and counts on bits. @type {(s: Signature) => string} */
const marked = s => [
    shown(s),
    ...(s.returns === undefined ? [] : [`gives back ${s.returns}`]),
    ...(s.fails === true ? ['may fail'] : []),
    ...(s.counts === undefined ? [] : [`counts ${s.counts}`]),
].join(', ')

/**
 * Why an interface that says `instructions` may not be one, or `null` where
 * it may: it is L0's `Memory`, or a part of it, since the target binds its
 * functions with instructions of its own, and the emitter knows no others.
 * So it is of `Memory`'s ABI, from which the memory is imported, it has no
 * types and no constants, which no host would make, and each of its
 * functions is one of `Memory`'s, with its signature and its marks.
 *
 * @type {(reference: Reference, name: string, i: Interface) => string | null}
 */
export const unbound = ({ memory }, name, { abi, types, constants = [], functions }) => {
    const [own, { abi: mine, functions: all }] = memory
    const stranger = functions.find(([f]) => all.every(([k]) => k !== f))
    const unlike = functions.flatMap(([f, s]) => {
        const m = all.find(([k]) => k === f)?.[1]
        return m === undefined || sameShape(s, m) && (s.fails === true) === (m.fails === true) && s.counts === m.counts && s.returns === m.returns ? []
            : [`${name}.${f} is L0's ${own}.${f}, which is ${marked(m)}, not ${marked(s)}`]
    })
    return abi !== mine && abi !== 'fjs:host' ? `${name} says instructions, so it is L0's ${own}, of ${mine}, not of ${abi}`
        : types.length > 0 || constants.length > 0 ? `${name} says instructions, so it has no types and no constants, which the target would not make`
        : stranger !== undefined ? `${name} says instructions, and ${stranger[0]} is no function of L0's ${own}, which the target binds`
        : unlike[0] ?? null
}

/**
 * Why two imports of the interfaces that a module imports would be one
 * import of different values, or `null` where none would: a constant and a
 * function, or two constants whose globals hold different WASM values,
 * that are imported from one ABI by one name. A host gives one value for
 * each name of an ABI, so it could bind only one of them. Two constants
 * whose globals hold one WASM value share the host's global, whatever
 * their types, as `f64` and `f64c` do, and two functions of one name share
 * the host's function, as the four `length`s do. The function that makes a
 * type's literals is a function of its interface's ABI here too, and that
 * ABI's `memory` and `data_base` are the loader's, so no constant or
 * function of the ABI has either name. An interface that says
 * `instructions` imports no function, since the target binds it, but its
 * ABI's `memory` is the loader's too, and a module imports one memory, so
 * the literals of a module that touches the memory are made in that ABI's.
 * So are `table` and `table_base` of the first ABI of an interface that the
 * target does not bind, from which a module that holds code imports the
 * loader's table. The emitter imports a maker once
 * for its ABI and its name, and it answers one WASM value, so two types
 * whose literals it makes are carried by that value. Two functions of one
 * name count on bits alike, `dup`, `drop` or not at all, and as L0's `Ref`
 * says NaNVM's do, so that an alias without the marker, beside `Ref` or
 * alone, cannot call a counting host function outside a hook, and a
 * function that is one of `Ref`'s has `Ref`'s signature, which is how
 * NaNVM's host exports it.
 *
 * `interfaces` are the module's by their names, and `globalOf` says the
 * WASM value of the global that holds a constant of a type, or `null`.
 *
 * @type {(reference: Reference, interfaces: View['imports'], globalOf: (t: Type) => string | null, loaded: readonly (readonly [string, Interface])[]) => string | null}
 */
export const shared = ({ ref, rename }, interfaces, globalOf, loaded) => {
    /** The `Ref` pairs of the host rename, which the signature and marker checks read back to L0. */
    const refRename = rename.filter(([module]) => module === ref[0])
    /** The L0 `Ref` name of a host function, or `member` where the name is already `Ref`'s or is no `Ref` function. @type {(member: string) => string} */
    const refName = member => refRename.find(([, , host]) => host === member)?.[1] ?? member
    /** The ABI and member that counting-marker agreement treats as one host function. @type {(abi: string, member: string) => readonly [string, string]} */
    const sameHost = (abi, member) => {
        const named = abi === 'fjs:host' ? refName(member) : member
        return [named === member ? abi : ref[1].abi, named]
    }
    // The target binds an interface that says instructions, so none of its functions is an import, and the memory that they touch is the loader's, from its ABI.
    const imports = loaded.filter(([, { instructions }]) => instructions !== true)
    const bound = loaded.filter(([, { instructions }]) => instructions === true)
    const reading = bound.length === 0 ? null : bound[0][1].abi
    const makers = imports.flatMap(([module, { types }]) => types.flatMap(([type, { literal, carrier }]) => {
        const i = literal === undefined ? null : at(literal.module)(interfaces)
        return literal === undefined || i === null ? [] : [/** @type {const} */ ([`${literal.module}.${literal.member}`, i.of.abi, literal.member, `${module}.${type}`, carrier])]
    }))
    const fns = [...imports.flatMap(([module, { abi, functions }]) => functions.map(([member]) => /** @type {const} */ ([`${module}.${member}`, abi, member]))), ...makers]
    /** How each function import counts on bits, by its name: L0's `Ref` first, which says how NaNVM's own functions count, and a maker not at all. @type {readonly (readonly [string, string, string, string])[]} */
    const marks = [
        ...ref[1].functions.map(([member, { counts }]) => /** @type {const} */ ([`L0's ${ref[0]}.${member}`, ref[1].abi, member, counts ?? 'nothing'])),
        ...imports.flatMap(([module, { abi, functions }]) => functions.map(([member, { counts }]) => /** @type {const} */ ([`${module}.${member}`, abi, member, counts ?? 'nothing']))),
        ...makers.map(([name, abi, member]) => /** @type {const} */ ([name, abi, member, 'nothing'])),
    ]
    // Every name of one host function says how it counts on bits alike, so that no unmarked alias calls a counting one outside a hook.
    const alias = marks.flatMap(([name, abi, member, c], j) => {
        const [abi0, member0] = sameHost(abi, member)
        const other = marks.find(([, a, m, x], k) => {
            const [abi1, member1] = sameHost(a, m)
            return k < j && abi0 === abi1 && member0 === member1 && x !== c
        })
        return other === undefined ? [] : [`the functions ${other[0]}, which counts ${other[3]}, and ${name}, which counts ${c}, are both the import ${member} of ${abi}, and its names count on bits alike`]
    })
    // A function that is one of NaNVM's own in L0's Ref has Ref's signature, as NaNVM's host exports it.
    const unlike = imports.flatMap(([module, { abi, functions }]) => abi !== ref[1].abi && abi !== 'fjs:host' ? [] : functions.flatMap(([member, s]) => {
        const named = refName(member)
        const r = ref[1].functions.find(([k]) => k === named)?.[1]
        return r === undefined || sameShape(s, r) ? [] : [`${module}.${member} is the import ${member} of ${abi}, which L0's ${ref[0]}.${named} declares as ${shown(r)}, not ${shown(s)}`]
    }))
    const cs = imports.flatMap(([module, { abi, constants = [] }]) => constants.map(([member, t]) => /** @type {const} */ ([`${module}.${member}`, abi, member, globalOf(t)])))
    /** What a module does that the loader gives it the import `member` of `abi` for, or `null` where it gives none. @type {(abi: string, member: string) => string | null} */
    const given = (abi, member) => (member === 'memory' || member === 'data_base') && makers.some(([, a]) => a === abi) ? 'makes literals'
        : member === 'memory' && abi === reading ? 'touches the memory'
        : null
    const loader = [...fns.map(([name, abi, member]) => /** @type {const} */ ([`function ${name}`, abi, member])), ...cs.map(([name, abi, member]) => /** @type {const} */ ([`constant ${name}`, abi, member]))]
        .find(([, abi, member]) => given(abi, member) !== null)
    // A module imports one memory: its literals' segment and the instructions are on the same one.
    const memories = reading === null ? undefined : makers.find(([, a]) => a !== reading)
    const first = imports.length === 0 ? null : imports[0][1].abi
    const table = [...fns.map(([name, abi, member]) => /** @type {const} */ ([`function ${name}`, abi, member])), ...cs.map(([name, abi, member]) => /** @type {const} */ ([`constant ${name}`, abi, member]))]
        .find(([, abi, member]) => (member === 'table' || member === 'table_base') && abi === first)
    const clash = cs.flatMap(([name, abi, member, w], j) => {
        // L0's Ref functions are NaNVM's functions, imported or not, so no constant is one of them.
        const f = [...fns, ...ref[1].functions.map(([member]) => /** @type {const} */ ([`L0's ${ref[0]}.${member}`, ref[1].abi, member]))].find(([, a, m]) => a === abi && m === member)
        const c = cs.find(([, a, m, x], k) => k < j && a === abi && m === member && x !== null && w !== null && x !== w)
        return f !== undefined ? [`the constant ${name} and the function ${f[0]} are both the import ${member} of ${abi}`]
            : c !== undefined ? [`the constants ${c[0]}, a global of ${c[3]}, and ${name}, a global of ${w}, are both the import ${member} of ${abi}`]
            : []
    })
    const carried = makers.flatMap(([, abi, member, type, c], j) => {
        const other = makers.find(([, a, m, , x], k) => k < j && a === abi && m === member && x !== c)
        return other === undefined ? [] : [`the literals of ${other[3]}, carried by ${other[4]}, and of ${type}, carried by ${c}, are both made by the import ${member} of ${abi}, which answers one WASM value`]
    })
    return loader !== undefined ? `the ${loader[0]} is the import ${loader[2]} of ${loader[1]}, which the loader gives a module that ${given(loader[1], loader[2])}`
        : memories !== undefined ? `the literals of ${memories[3]} are made in the memory of ${memories[1]}, and ${bound[0][0]} touches the memory of ${reading}, but a module imports one memory`
        : table !== undefined ? `the ${table[0]} is the import ${table[2]} of ${table[1]}, which the loader gives a module that holds code`
        : clash[0] ?? carried[0] ?? alias[0] ?? unlike[0] ?? null
}
