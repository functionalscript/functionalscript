/**
 * The example of [`README.md`](./README.md) (String Literals and Escape Sequences) with every output
 * `fjs compile` makes of it, called as JavaScript and as WebAssembly with
 * `0`, `1` and `2`.
 *
 * @module
 */

import entry from './sample.f.js'
import { functionDemo } from '../../../fjs/nanvm/demos/function-page/module.f.js'
import { functionPlaceAt } from '../../../fjs/nanvm/demos/samples/module.f.js'

export const demo = functionDemo({ place: functionPlaceAt('spec/lexical/string-escapes'), entry })
