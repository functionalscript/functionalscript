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
    message: "this statement does nothing: FunctionalScript admits a call here, not a value thrown away",
    width: 3,
    label: "JavaScript reads `o.x` here and discards it",
    help: "remove the statement, or bind the value with `const` and use it:",
    fix: "    return o.x + 1;",
    note: "refused by design, see spec/functions/refused/call-statements/expression-statements/README.md",
}

/**
 * What JavaScript answers for `sample.mjs`, its default export as `String`
 * spells it. No FunctionalScript module imports the sample, which is none:
 * the host proof, `proof.mjs`, holds this to it.
 */
export const answer = '1'

/**
 * The text of `sample.mjs`, which the proof pins what `fjs compile` prints
 * for. The host proof, `proof.mjs`, holds it to the file.
 */
export const sample = "/** @type {(o: { readonly x: number }) => number} */\nconst f = o => {\n    o.x;\n    return o.x + 1;\n};\nexport default f({ x: 0 });\n"

export const demo = refusedDemo({ directory: 'spec/functions/refused/call-statements/expression-statements', answer, alternative, suggestion })
