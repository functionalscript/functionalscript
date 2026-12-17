/**
 * The refused construct of [`README.md`](./README.md): what `fjs compile`
 * prints for it, the message the page proposes it print instead, what
 * JavaScript answers for the same module, and the FunctionalScript spelling.
 *
 * @module
 *
 * @import { Suggestion } from '../../../../fjs/compiler/refused_demo/types.ts'
 */

import alternative from './alternative.f.js'
import { refusedDemo } from '../../../../fjs/compiler/refused_demo/module.f.js'

/**
 * The message the page proposes for the refusal: the reason, at the refused
 * token, and the alternative's line.
 *
 * @type {Suggestion}
 */
export const suggestion = {
    message: "`globalThis` is not bound: a FunctionalScript module reads only what it binds or imports",
    width: 10,
    label: "JavaScript reads the global `globalThis` here",
    help: "write the function, or import it from a module:",
    fix: "const max = (a, b) => a < b ? b : a;",
    note: "refused by design, see spec/refused/bindings/globals/README.md",
}

/**
 * What JavaScript answers for `sample.mjs`, its default export as `String`
 * spells it. No FunctionalScript module imports the sample, which is none:
 * the host proof, `proof.mjs`, holds this to it.
 */
export const answer = '2'

/**
 * The text of `sample.mjs`, which the proof pins what `fjs compile` prints
 * for. The host proof, `proof.mjs`, holds it to the file.
 */
export const sample = "export default globalThis.Math.max(1, 2);\n"

export const demo = refusedDemo({ directory: 'spec/refused/bindings/globals', answer, alternative, suggestion })
