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
import { equal } from '../../module.f.js'
import { checkedWithHeap, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { checkedWithArrays, withArrays } from '../../runtime/containers/module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/module.f.js'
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
 * @type {(components: Components) => Result<Providers, string>}
 */
export const compose = ({ any, heap }) => {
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
 * Checked Any needs Heap.type_of. Function values extend the array holder.
 *
 * @param {{ readonly debug?: boolean, readonly checkedKind?: boolean, readonly paged?: boolean }} options
 * @param {boolean} irArrays
 * @param {boolean} irFunctions
 * @returns {Components}
 */
export const components = (options, irArrays, irFunctions) => {
    const checked = options.debug === true || options.checkedKind === true
    const heap = options.paged === false
        ? (checked ? countedArena : releaseArena)
        : (checked ? checkedPagedHeap : pagedHeap)
    const any = irFunctions ? (checked ? checkedWithFunctions : withFunctions)
        : irArrays ? (checked ? checkedWithArrays : withArrays)
        : checked ? checkedWithHeap : anyWithHeap
    return { any: { component: { label: checked ? 'checked Any' : 'Any', module: any }, requiresTypeOf: checked ? typeOf : null }, heap }
}
