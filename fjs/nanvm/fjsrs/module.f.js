/**
 * The program `fjsrs` is: the `fjs` command line compiled to Rust and run
 * on NaNVM, with no JavaScript host
 * ([console program](../../../nanvm/lib/todo/console-program.md)).
 *
 * It is the same dispatch `fjs` runs, over the commands that run natively:
 * the stable table, which is `compile`. The other commands of
 * [`fjs/module.f.js`](../../module.f.js) move here as the effects they ask
 * for are performed natively
 * ([Node effects](../../../todo/nanvm-effects-node-operations.md)).
 *
 * [`./build`](./build/module.f.js) compiles this module to the Rust the
 * `nanvm-fjsrs` crate links.
 *
 * @module
 *
 * @import { NodeOp, Program, Write } from '../../effects/node/types.ts'
 * @import { Commands } from '../../cli/types.ts'
 */

import { dispatch } from '../../cli/module.f.js'
import { commands as stable } from '../../stable.f.js'

/** The commands that run natively. @type {Commands<NodeOp>} */
export const commands = stable

/** @type {Program<NodeOp | Write>} */
export const main = dispatch(commands)
