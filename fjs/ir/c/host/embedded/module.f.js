/**
 * The files of the C host of a CLI program as data inside a program, each
 * by its name, which [the generator](../../../build/gen/module.f.js) read
 * from the directory above, so that a compiler writes a C program whole.
 *
 * @module
 */

import files from './gen.files.js'

/** The host's files: the name and the text of each. */
export const hostFiles = /** @type {readonly (readonly [name: string, text: string])[]} */ (files)
