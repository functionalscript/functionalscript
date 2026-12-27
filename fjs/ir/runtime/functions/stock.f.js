/**
 * Any's stock modules where the IR heap holds function values:
 * [Functions' modules](./module.f.js) of String's own
 * [representation of a long string](../string/rep.f.js), which Functions,
 * and Containers, BigInt and Number under it, take as a parameter and do
 * not name
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), decision 4).
 *
 * @module
 *
 * @import { Module } from '../../types.ts'
 */

import { rep } from '../string/rep.f.js'
import { modulesOf } from './module.f.js'

const modules = modulesOf(rep)

/**
 * Any's IR module where the IR heap holds long strings, arrays, objects
 * and function values, which a program links whenever it holds containers in
 * the IR heap.
 *
 * @type {Module}
 */
export const withFunctions = modules.plain

/**
 * {@link withFunctions} for a debug build: the debug heap's `type_of`
 * checks the block of each reference into the IR heap before the hooks
 * count it.
 *
 * @type {Module}
 */
export const checkedWithFunctions = modules.checked
