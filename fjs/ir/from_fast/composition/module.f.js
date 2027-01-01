/**
 * Static providers for the program linker's Any, String and Heap passes.
 *
 * @import { Component, Components, Options, Providers } from './types.ts'
 * @import { Fn, Module } from '../../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @module
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { sameShape } from '../../check/binding/module.f.js'
import { sameShapes, undeclared } from '../../check/known/module.f.js'
import { equal } from '../../module.f.js'
import { hostKinds } from '../../runtime/any/module.f.js'
import { unfit } from '../../runtime/claims/module.f.js'
import { stock } from '../../runtime/claims/stock.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/stock.f.js'
import { debugIface, checkedPaged, copied, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'
import { modules as narrowModules, withHeap as narrowStrings } from '../../runtime/string/narrow/module.f.js'
import { sameEncoding } from '../link/module.f.js'

/**
 * Whether two definitions of a sealed type say the same of what the
 * emitters and the checker read of it for a string: its variants, its
 * carrier, its hooks, its copy variants, the maker and the encoding of
 * its literals, its static block among them, and its shapes.
 *
 * @type {(a: import('../../types.ts').SealedDef, b: import('../../types.ts').SealedDef) => boolean}
 */
const sameDefinition = (a, b) => {
    const [x, y] = [a.literal, b.literal]
    const [e, f] = [x?.encoding, y?.encoding]
    return a.variants.join() === b.variants.join() && a.carrier === b.carrier && a.kind === b.kind && a.dup === b.dup && a.drop === b.drop
        && (a.copy ?? []).join() === (b.copy ?? []).join()
        && x?.variant === y?.variant && x?.module === y?.module && x?.member === y?.member
        && (e === undefined ? f === undefined : sameEncoding(e, f))
        && (a.shapes === undefined) === (b.shapes === undefined)
        && (a.shapes === undefined || b.shapes === undefined || sameShapes(a.shapes, b.shapes))
}

/**
 * Whether two functions are the same, part for part: one object, or the
 * same parameters, result, body, hint and marks, which are all that a
 * function declares: whether a call of it may fail is no mark of it, since
 * the checker infers that from the bodies.
 *
 * @type {(a: Fn, b: Fn) => boolean}
 */
const sameFn = (a, b) => a === b || (equal(a.params, b.params) && equal(a.result, b.result) && equal(a.body, b.body)
    && equal([a.inline, a.counts, a.slot, a.root, a.lends, a.extractsCodeUnits], [b.inline, b.counts, b.slot, b.root, b.lends, b.extractsCodeUnits]))

/**
 * Whether two modules are the same, part for part: their imports, their
 * constants, their exports, and each function by its name and
 * {@link sameFn}, in order. Imports, constants and definitions are the same
 * where they are one object, which holds for the modules that this root
 * builds, immutable and from one source. It is no rule for the
 * compatibility of components that others build.
 *
 * @type {(a: Module, b: Module) => boolean}
 */
const sameModule = (a, b) => a === b || (a.imports === b.imports && a.constants === b.constants && a.defines === b.defines
    && a.exports.join() === b.exports.join() && a.functions.length === b.functions.length
    && a.functions.every(([k, f], i) => k === b.functions[Number(i)][0] && sameFn(f, b.functions[Number(i)][1])))

const typeOf = assertNotNullish(debugIface.functions.find(([name]) => name === 'type_of'))[1]

/**
 * The components of the composition that `options` choose, each built by
 * its factory from the one record of the chosen strings: Any's module,
 * which holds arrays, objects and functions, and String's.
 * Every program links that Any: the strings-only Any that
 * `containers: false` linked went with it (S2 step 3). Checked Any needs
 * Heap.type_of. `copies` is the paged heap for a host that works in copies
 * of the process, which the C host's effect runner is; no debug heap serves
 * one.
 *
 * @type {(options: Options) => Components}
 */
export const components = options => {
    const checked = options.debug === true || options.checkedKind === true
    const narrow = options.strings === 'narrow'
    /** @type {Component} */
    const heap = options.paged === false
        ? (checked ? { label: 'counted arena', module: countedHeap } : { label: 'release arena', module: releaseHeap })
        : (checked ? { label: 'checked paged heap', module: checkedPaged }
            : options.copies === true ? { label: 'paged heap of copies', module: copied }
            : { label: 'paged heap', module: paged })
    const any = narrow ? (checked ? narrowModules.checked : narrowModules.plain) : (checked ? checkedWithFunctions : withFunctions)
    return {
        any: { component: { label: checked ? 'checked Any' : 'Any', module: any }, requiresTypeOf: checked ? typeOf : null },
        heap,
        claims: stock,
        string: narrow ? narrowStrings : stringWithHeap,
    }
}

/**
 * Every composition that the root builds: the components of each choice
 * of strings, of checks and of Heap. They are all that {@link fitting}
 * takes.
 */
const built = /** @type {const} */ (['stock', 'narrow']).flatMap(strings => [
    ...[false, true].flatMap(debug => [true, false].map(paged => components({ strings, debug, paged }))),
    components({ strings, copies: true }),
])

/**
 * Why `selected` are the components of no composition that the root
 * builds, or `null` where they are those of one: Any's module, String's,
 * the Heap, the claims and what Any requires of the Heap, each
 * the same as that composition's, part for part. A composition is built
 * from one record of strings, so no part of one stands with a part of
 * another, or with a part that was built in another way, whatever the
 * parts declare of themselves and of each other.
 *
 * @type {(selected: Components) => string | null}
 */
const unbuilt = selected => {
    const no = /** @type {const} */ ('that the root builds')
    const ofAny = built.filter(c => sameModule(c.any.component.module, selected.any.component.module))
    if (ofAny.length === 0) { return `${selected.any.component.label}'s module is none ${no}` }
    const ofString = ofAny.filter(c => sameModule(c.string, selected.string))
    if (ofString.length === 0) { return `String's module is not the one ${no} with ${selected.any.component.label}'s` }
    const ofHeap = ofString.filter(c => sameModule(c.heap.module, selected.heap.module))
    if (ofHeap.length === 0) { return `${selected.heap.label} is no Heap ${no} with ${selected.any.component.label}'s module` }
    return ofHeap.some(c => equal(c.claims, selected.claims) && equal(c.any.requiresTypeOf ?? [], selected.any.requiresTypeOf ?? []))
        ? null : `the claims and what ${selected.any.component.label} requires of the Heap are not those ${no}`
}

/**
 * Check the selected Heap before any program linking or reachability pruning.
 * Its function definition supplies the shape and its export list grants access.
 * Before that, the components' claims must be those of the selected Any:
 * each a claim of its type, standing together, and giving the very shapes
 * that it declares, which must be well formed. The root builds no
 * declaration of its own to check
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), Claims).
 * @type {(components: Components) => string | null}
 */
export const fitting = selected => {
    const { any, heap, claims, string } = selected
    const def = any.component.module.defines?.types.find(([name]) => name === 'any')?.[1]
    if (def === undefined) { return `${any.component.label} defines no type any` }
    // the claims are the selected Any's own, and what it declares for them is well formed
    const unshaped = unfit(claims, def, hostKinds.map(([nibble]) => nibble)) ?? undeclared(def)
    if (unshaped !== null) { return `the claims of ${any.component.label}'s word: ${unshaped}` }
    const required = any.requiresTypeOf
    if (required !== null) {
        const fn = heap.module.functions.find(([name]) => name === 'type_of')
        const need = `${any.component.label} requires Heap.type_of`
        if (!heap.module.exports.includes('type_of') || fn === undefined) {
            return `${need}, which ${heap.label} does not provide as an exported function`
        }
        if (!sameShape(required, fn[1]) || !equal([required.counts, required.root], [fn[1].counts, fn[1].root])) {
            return `${need}, but ${heap.label} exports it with an incompatible signature`
        }
    }
    // String's module and Any's are built from one record of strings: the type that both define, with the layout
    // of its literals and its shapes, is the same, part for part, so no String of one record goes with an Any of another.
    const theirs = string.defines?.types.find(([name]) => name === 'any')?.[1]
    if (theirs === undefined || !sameDefinition(def, theirs)) { return `String defines another type any than ${any.component.label} does` }
    // What the parts declare agrees. That is no proof that they were built together: a function's body may
    // be changed with its declarations left as they were. So the parts are, each and
    // together, those of one composition that the root builds.
    return unbuilt(selected)
}

/**
 * The providers that `selected` components are, or why they do not fit ({@link fitting}).
 *
 * @type {(selected: Components) => Result<Providers, string>}
 */
export const provided = selected => {
    const unfitting = fitting(selected)
    return unfitting !== null ? error(unfitting) : ok({ any: selected.any.component.module, heap: selected.heap.module, string: selected.string })
}

/**
 * The providers of the composition that `options` choose, or why its
 * components do not fit ({@link fitting}). The caller chooses by names
 * alone: it hands in no module, record or claim, so the only compositions
 * that this answers are of components built from one record.
 *
 * @type {(options: Options) => Result<Providers, string>}
 */
export const compose = options => provided(components(options))
