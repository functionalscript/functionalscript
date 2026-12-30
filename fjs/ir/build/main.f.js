/**
 * The IR's CLI as a program: its `main` is a function literal, which the
 * lowering takes as an export, so `build` builds this module itself.
 *
 * @module
 *
 * @import { NodeProgram } from '../../effects/node/types.ts'
 */

import { dispatch } from '../../cli/module.f.js'
import { commands } from './module.f.js'
import { commands as runCommands } from './run/module.f.js'

/** @type {NodeProgram} */
export const main = options => dispatch([...commands, ...runCommands])(options)
