/**
 * Static providers for the program linker's Any, String and Heap passes.
 *
 * @import { Component, Components, Providers } from './types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @module
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { sameShape } from '../../check/module.f.js'
import { undeclared } from '../../check/known/module.f.js'
import { equal } from '../../module.f.js'
import { hostKinds, hostUnit } from '../../runtime/any/module.f.js'
import { unfit } from '../../runtime/claims/module.f.js'
import { stock } from '../../runtime/claims/stock.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/stock.f.js'
import { debugIface, checkedPaged, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

const typeOf = assertNotNullish(debugIface.functions.find(([name]) => name === 'type_of'))[1]

/** @type {Component} */
const releaseArena = { label: 'release arena', module: releaseHeap }
/** @type {Component} */
const countedArena = { label: 'counted arena', module: countedHeap }
/** @type {Component} */
const pagedHeap = { label: 'paged heap', module: paged }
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
 * @type {(components: Components) => Result<Providers, string>}
 */
export const compose = ({ any, heap, claims }) => {
    const def = any.component.module.defines?.types.find(([name]) => name === 'any')?.[1]
    if (def === undefined) { return error(`${any.component.label} defines no type any`) }
    // the claims are the selected Any's own, and what it declares for them is well formed
    const unshaped = unfit(claims, def, hostKinds.map(([nibble]) => nibble)) ?? undeclared(def)
    if (unshaped !== null) { return error(`the claims of ${any.component.label}'s word: ${unshaped}`) }
    // The hosts read and write the units of a string in the memory, a static one's as a heap's, as UTF-16 units of
    // two bytes. A provider with units of another width is sound with an adapter of both ways and none is built,
    // so this refusal is a gate for the time being and no rule of composition: it goes when the adapter comes.
    // A definition is composed before it is checked, so an encoding that came with no block is refused here too.
    const encoding = def.literal?.encoding
    const block = /** @type {NonNullable<typeof encoding>['block'] | undefined | null} */ (encoding?.block)
    if (encoding !== undefined && (block === undefined || block === null)) { return error(`${any.component.label}'s literal encoding lays out no static block`) }
    const unit = block?.unit ?? hostUnit
    if (unit !== hostUnit) { return error(`${any.component.label}'s static strings have units of ${unit} bytes, and the hosts read units of ${hostUnit}`) }
    const required = any.requiresTypeOf
    if (required !== null) {
        const fn = heap.module.functions.find(([name]) => name === 'type_of')
        const need = `${any.component.label} requires Heap.type_of`
        if (!heap.module.exports.includes('type_of') || fn === undefined) {
            return error(`${need}, which ${heap.label} does not provide as an exported function`)
        }
        if (!sameShape(required, fn[1]) || !equal([required.counts, required.root], [fn[1].counts, fn[1].root])) {
            return error(`${need}, but ${heap.label} exports it with an incompatible signature`)
        }
    }
    return ok({ any: any.component.module, heap: heap.module, string: stringWithHeap })
}

/**
 * Checked Any needs Heap.type_of. Every program links Any's module that holds
 * arrays, objects and function values in the IR heap: the strings-only Any
 * that `containers: false` linked went with it (S2 step 3).
 *
 * @param {{ readonly debug?: boolean, readonly checkedKind?: boolean, readonly paged?: boolean }} options
 * @returns {Components}
 */
export const components = options => {
    const checked = options.debug === true || options.checkedKind === true
    const heap = options.paged === false
        ? (checked ? countedArena : releaseArena)
        : (checked ? checkedPagedHeap : pagedHeap)
    const any = checked ? checkedWithFunctions : withFunctions
    return { any: { component: { label: checked ? 'checked Any' : 'Any', module: any }, requiresTypeOf: checked ? typeOf : null }, heap, claims: stock }
}
