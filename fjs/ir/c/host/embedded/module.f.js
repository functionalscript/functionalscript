/**
 * The files of the C host of a CLI program as data inside a program, each
 * by its name, which [the generator](../../../build/gen/module.f.js) read
 * from the directory above, so that a compiler writes a C program whole.
 *
 * @module
 */

import { helperCodeOf } from '../../../from_fast/bound/module.f.js'
import files from './gen.files.js'

/** The host's files: the name and the text of each. */
export const hostFiles = /** @type {readonly (readonly [name: string, text: string])[]} */ (files)

/**
 * The codes that the host tells a function value by, for the C emitter's
 * `header`: the macro of each and its function. `FJS_CODE_REF_MAP` is the
 * code of a reference map, which [copies.c](../copies.c) moves no new one of.
 *
 * @type {readonly (readonly [macro: string, name: string])[]}
 */
export const hostCodes = [['FJS_CODE_REF_MAP', helperCodeOf('refMap')]]
