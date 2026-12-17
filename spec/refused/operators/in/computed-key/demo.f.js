/**
 * The refused construct of [`README.md`](./README.md): what `fjs compile`
 * prints for it, the message the page proposes it print instead, what
 * JavaScript answers for the same module, and the FunctionalScript spelling.
 *
 * @module
 *
 * @import { Suggestion } from '../../../../../fjs/compiler/refused_demo/types.ts'
 */

import alternative from './alternative.f.js'
import { refusedDemo } from '../../../../../fjs/compiler/refused_demo/module.f.js'

/**
 * The message the page proposes for the refusal: the reason, at the refused
 * token, and the alternative's line.
 *
 * @type {Suggestion}
 */
export const suggestion = {
    message: '`in` takes a string literal as its key: a key computed at run time is `hasEntry`\'s to test',
    width: 2,
    label: 'JavaScript evaluates `k` here and asks the prototype chain for it',
    help: 'ask for an own entry with `hasEntry` (spec/property-access/entries):',
    fix: 'export default hasEntry({ a: 1 }, k);',
    note: 'refused by design, see spec/refused/operators/in/computed-key/README.md',
}

/**
 * What JavaScript answers for `sample.mjs`, its default export as `String`
 * spells it. No FunctionalScript module imports the sample, which is none:
 * the host proof, `proof.mjs`, holds this to it.
 */
export const answer = 'true'

/**
 * The text of `sample.mjs`, which the proof pins what `fjs compile` prints
 * for. The host proof, `proof.mjs`, holds it to the file.
 */
export const sample = 'const k = "a";\nexport default k in { a: 1 };\n'

export const demo = refusedDemo({ directory: 'spec/refused/operators/in/computed-key', answer, alternative, suggestion })
