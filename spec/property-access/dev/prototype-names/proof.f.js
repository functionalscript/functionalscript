import { assert, assertEq } from '../../../../fjs/asserts/module.f.js'
import { report, suggestedText } from '../../../../fjs/compiler/refused_demo/module.f.js'
import alternative from './alternative.f.js'
import { demo, sample, suggestion } from './demo.f.js'

export const proof = {
    // `acc.prototype-name` (spec/todo/refused-constructs.md): the message and the position.
    refused: () => {
        const r = report(sample)
        assert(r[0] === 'error', 'acc.prototype-name is accepted')
        assertEq(r[1][1], "sample.mjs:1:26 - error: `toString` cannot be read as a property, since JavaScript defines it on built-in values; call it, `a.toString(…)`, or read your own property with the `entry` helper (specification: property-access/entries)")
    },
    alternative: () => assertEq(String(alternative), "undefined"),
    // The proposed message is at the refused token, and its fix is the alternative's line.
    suggested: () => {
        const r = report(sample)
        assert(r[0] === 'error')
        const text = suggestedText(suggestion)(sample)(r[1])
        assert(text.includes(`\n          ${suggestion.fix}\n`), text)
    },
    demo: () => assertEq(demo.init.source[0], 'loading'),
}
