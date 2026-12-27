/**
 * Static providers for the program linker's Any, String and Heap passes.
 *
 * @import { Component, Components, Options, Providers } from './types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @module
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { sameShape } from '../../check/module.f.js'
import { sameShapes, undeclared } from '../../check/known/module.f.js'
import { equal } from '../../module.f.js'
import { hostKinds, hostUnit } from '../../runtime/any/module.f.js'
import { unfit } from '../../runtime/claims/module.f.js'
import { stock } from '../../runtime/claims/stock.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/stock.f.js'
import { debugIface, checkedPaged, copied, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'
import { modules as narrowModules, withHeap as narrowStrings } from '../../runtime/string/narrow/module.f.js'

/**
 * Whether two definitions of a sealed type say the same of what the
 * emitters and the checker read of it for a string: its variants, its
 * carrier, its hooks, the maker and the encoding of its literals, its
 * static block among them, and its shapes.
 *
 * @type {(a: import('../../types.ts').SealedDef, b: import('../../types.ts').SealedDef) => boolean}
 */
const sameDefinition = (a, b) => {
    const [x, y] = [a.literal, b.literal]
    const [e, f] = [x?.encoding, y?.encoding]
    return a.variants.join() === b.variants.join() && a.carrier === b.carrier && a.kind === b.kind && a.dup === b.dup && a.drop === b.drop
        && x?.variant === y?.variant && x?.module === y?.module && x?.member === y?.member
        && (e === undefined) === (f === undefined)
        && (e === undefined || f === undefined || (e.staticTag === f.staticTag && e.unitShift === f.unitShift
            && e.shortTags.join() === f.shortTags.join()
            && e.block.header === f.block.header && e.block.length === f.block.length && e.block.unit === f.block.unit))
        && (a.shapes === undefined) === (b.shapes === undefined)
        && (a.shapes === undefined || b.shapes === undefined || sameShapes(a.shapes, b.shapes))
}

const typeOf = assertNotNullish(debugIface.functions.find(([name]) => name === 'type_of'))[1]

/** @type {Component} */
const releaseArena = { label: 'release arena', module: releaseHeap }
/** @type {Component} */
const countedArena = { label: 'counted arena', module: countedHeap }
/** @type {Component} */
const pagedHeap = { label: 'paged heap', module: paged }
/** @type {Component} */
const copiedHeap = { label: 'paged heap of copies', module: copied }
/** @type {Component} */
const checkedPagedHeap = { label: 'checked paged heap', module: checkedPaged }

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
export const fitting = ({ any, heap, claims, string }) => {
    const def = any.component.module.defines?.types.find(([name]) => name === 'any')?.[1]
    if (def === undefined) { return `${any.component.label} defines no type any` }
    // the claims are the selected Any's own, and what it declares for them is well formed
    const unshaped = unfit(claims, def, hostKinds.map(([nibble]) => nibble)) ?? undeclared(def)
    if (unshaped !== null) { return `the claims of ${any.component.label}'s word: ${unshaped}` }
    // The hosts read and write the units of a string in the memory, a static one's as a heap's, as UTF-16 units of
    // two bytes. A provider with units of another width is sound with an adapter of both ways and none is built,
    // so this refusal is a gate for the time being and no rule of composition: it goes when the adapter comes.
    const unit = def.literal?.encoding?.block.unit ?? hostUnit
    if (unit !== hostUnit) { return `${any.component.label}'s static strings have units of ${unit} bytes, and the hosts read units of ${hostUnit}` }
    // String's module and Any's are built from one record of strings: the type that both define, with the layout
    // of its literals and its shapes, is the same, part for part, so no String of one record goes with an Any of another.
    const theirs = string.defines?.types.find(([name]) => name === 'any')?.[1]
    if (theirs === undefined || !sameDefinition(def, theirs)) { return `String defines another type any than ${any.component.label} does` }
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
    return null
}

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
    const heap = options.paged === false
        ? (checked ? countedArena : releaseArena)
        : (checked ? checkedPagedHeap : options.copies === true ? copiedHeap : pagedHeap)
    const narrow = options.strings === 'narrow'
    const any = narrow ? (checked ? narrowModules.checked : narrowModules.plain) : (checked ? checkedWithFunctions : withFunctions)
    return {
        any: { component: { label: checked ? 'checked Any' : 'Any', module: any }, requiresTypeOf: checked ? typeOf : null },
        heap,
        claims: stock,
        string: narrow ? narrowStrings : stringWithHeap,
    }
}

/**
 * The providers of the composition that `options` choose, or why its
 * components do not fit ({@link fitting}). The caller chooses by names
 * alone: it hands in no module, record or claim, so the only compositions
 * that this answers are of components built from one record.
 *
 * @type {(options: Options) => Result<Providers, string>}
 */
export const compose = options => {
    const selected = components(options)
    const unfitting = fitting(selected)
    return unfitting !== null ? error(unfitting) : ok({ any: selected.any.component.module, heap: selected.heap.module, string: selected.string })
}
