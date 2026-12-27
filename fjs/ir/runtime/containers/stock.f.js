/**
 * Any's stock modules where the IR heap holds long strings and arrays:
 * [Containers' modules](./module.f.js) of String's own
 * [representation of a long string](../string/rep.f.js), which Containers
 * takes as a parameter and does not name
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
 * Any's IR module where the IR heap holds long strings and arrays, which a
 * program links.
 *
 * @type {Module}
 */
export const withArrays = modules.plain

/**
 * {@link withArrays} for a debug build: the debug heap's `type_of` checks
 * the block of each reference into the IR heap before the hooks count it.
 *
 * @type {Module}
 */
export const checkedWithArrays = modules.checked
