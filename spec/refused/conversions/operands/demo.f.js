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
    message: "`Number` is a conversion: it takes exactly one operand",
    width: 6,
    label: "JavaScript ignores the `2` here",
    help: "convert one value:",
    fix: "export default Number(\"1\");",
    note: "refused by design, see spec/refused/conversions/operands/README.md",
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
export const sample = "// @ts-expect-error: TypeScript refuses the second operand too\nexport default Number(\"1\", 2);\n"

export const demo = refusedDemo({ directory: 'spec/refused/conversions/operands', answer, alternative, suggestion })
