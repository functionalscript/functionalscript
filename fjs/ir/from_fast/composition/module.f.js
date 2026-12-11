/**
 * Static providers for the program linker's Any, String and Heap passes.
 *
 * @import { Module } from '../../types.ts'
 * @module
 */

import { checkedWithHeap, withHeap as anyWithHeap } from '../../runtime/any/module.f.js'
import { checkedWithArrays, withArrays } from '../../runtime/containers/module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/module.f.js'
import { checkedPaged, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

/**
 * Checked Any needs Heap.type_of. Function values extend the array holder.
 *
 * @param {{ readonly debug?: boolean, readonly checkedKind?: boolean, readonly paged?: boolean }} options
 * @param {boolean} irArrays
 * @param {boolean} irFunctions
 * @returns {{ readonly any: Module, readonly string: Module, readonly heap: Module }}
 */
export const providers = (options, irArrays, irFunctions) => {
    const checked = options.debug === true || options.checkedKind === true
    const heap = options.paged === false
        ? (checked ? countedHeap : releaseHeap)
        : (checked ? checkedPaged : paged)
    const any = irFunctions ? (checked ? checkedWithFunctions : withFunctions)
        : irArrays ? (checked ? checkedWithArrays : withArrays)
        : checked ? checkedWithHeap : anyWithHeap
    return { any, string: stringWithHeap, heap }
}
